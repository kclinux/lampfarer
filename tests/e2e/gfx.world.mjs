// The world art in a real browser. Uses the graphics test rooms zz_gx_* and their debug helper __LF.extensions.gx. Five regions painted, the figures, pickups and icons, every standard
// effect preset, the five weathers and the skin, with no error and no fallback for a gfx id.
import assert from 'node:assert/strict';
import { gameCaller, groupCaller, inPlay, loggedErrors, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['gfx'];

const REGIONS = [
  ['hearthglade', 'zz_gx_hg', 'motes'],
  ['thornwood', 'zz_gx_tw', 'leaves'],
  ['glimmerdeep', 'zz_gx_gd', 'snow'],
  ['cinderforge', 'zz_gx_cf', 'embers'],
  ['hollow', 'zz_gx_ho', 'gloam'],
];
const CLASSES = ['emberwright', 'gladewatch', 'stonewarden'];
const NPCS = ['maren', 'brannoch', 'tindra', 'fenn'];
const PICKUPS = ['glim', 'resin', 'glass', 'ore', 'core', 'health', 'key', 'heart', 'moth'];
const STANDARD = (
  'hit_spark hit_crit hit_block muzzle shot_trail_ember shot_trail_arrow shot_trail_shard wall_puff dust_step dust_land dash_trail ' +
  'blink_out blink_in hurt death_dissolve elite_aura heal levelup pickup_glim pickup_res pickup_health pot_break node_break chest_open flame ' +
  'flame_burst kindle_ignite bramble_burn smoke frost_puff ice_slide splash_water splash_lava block_dust plate_click rune_glow beam_hit ' +
  'mirror_glint switch_spark gate_dust waystone_rise moth_flutter spawn_in tele_flash nova shield_block reflect boss_charge boss_slam ' +
  'boss_death gloam_wisp ember_trail'
).split(' ');

/**
 * Mean brightness (0..255) and the number of distinct colors of the frame on the canvas.
 * @param {import('playwright').Page} page the page with the debug build
 * @returns {Promise<{ mean: number, colors: number }>} the mean brightness and the colors
 */
function frame(page) {
  return page.evaluate(() => {
    // read from a copy, so the game's own canvas is never read back
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game')), // the game page has it
      pageWindow = /** @type {Window & { zzGraphicsCopy?: HTMLCanvasElement }} */ (window),
      copy = pageWindow.zzGraphicsCopy || (pageWindow.zzGraphicsCopy = document.createElement('canvas'));
    if (copy.width !== canvas.width) {
      copy.width = canvas.width;
      copy.height = canvas.height;
    }
    const copyContext = /** @type {CanvasRenderingContext2D} */ (copy.getContext('2d', { willReadFrequently: true }));
    copyContext.drawImage(canvas, 0, 0);
    const pixels = copyContext.getImageData(0, 0, copy.width, copy.height).data,
      seen = new Set();
    let sum = 0,
      sampled = 0;
    for (let i = 0; i < pixels.length; i += 4 * 37) {
      sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      sampled++;
      seen.add(((pixels[i] >> 3) << 10) | ((pixels[i + 1] >> 3) << 5) | (pixels[i + 2] >> 3));
    }
    return { mean: sum / sampled, colors: seen.size };
  });
}
/**
 * Mean color of the frame, to tell the regions apart.
 * @param {import('playwright').Page} page the page with the debug build
 * @returns {Promise<number[]>} the mean red, green and blue
 */
function tint(page) {
  return page.evaluate(() => {
    // read from a copy, so the game's own canvas is never read back
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game')), // the game page has it
      pageWindow = /** @type {Window & { zzGraphicsCopy?: HTMLCanvasElement }} */ (window),
      copy = pageWindow.zzGraphicsCopy || (pageWindow.zzGraphicsCopy = document.createElement('canvas'));
    if (copy.width !== canvas.width) {
      copy.width = canvas.width;
      copy.height = canvas.height;
    }
    const copyContext = /** @type {CanvasRenderingContext2D} */ (copy.getContext('2d', { willReadFrequently: true }));
    copyContext.drawImage(canvas, 0, 0);
    const pixels = copyContext.getImageData(0, 0, copy.width, copy.height).data;
    let red = 0,
      green = 0,
      blue = 0,
      sampled = 0;
    for (let i = 0; i < pixels.length; i += 4 * 41) {
      red += pixels[i];
      green += pixels[i + 1];
      blue += pixels[i + 2];
      sampled++;
    }
    return [red / sampled, green / sampled, blue / sampled];
  });
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const game = gameCaller(evaluate);
  await evaluate('LF.manual(true)');
  await evaluate('LF.newGame({})');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');

  // Every graphics id this scenario needs is registered.
  for (const [region] of REGIONS) assert.ok(registry.tileset.includes(region), 'tileset ' + region);
  for (const id of STANDARD) assert.ok(registry.fx.includes(id), 'preset ' + id);
  for (const [, , weather] of REGIONS) assert.ok(registry.weather.includes(weather), 'weather ' + weather);
  for (const key of ['hero'].concat(
    NPCS.map((npc) => 'npc:' + npc),
    PICKUPS.map((kind) => 'pickup:' + kind),
    ['glim', 'resin', 'glass', 'ore', 'core'].map((name) => 'icon:' + name),
  )) {
    assert.ok(registry.sprite.includes(key), 'sprite ' + key);
  }
  assert.ok(registry.skin.includes('skin'), 'the skin');
  const icons = registry.sprite.filter((id) => id.startsWith('icon:'));
  assert.ok(icons.length >= 40, 'the icon set');

  // Five regions: each paints a full frame, each has its own color, and weather runs.
  /** @type {Record<string, number[]>} */
  const tints = {},
    /** @type {Record<string, number>} */
    means = {};
  for (const [region, room, weather] of REGIONS) {
    await game((LF, id) => LF.warp(id, 'default'), room);
    await evaluate('LF.step(150, true)');
    /** @type {import('./lib/scenario.mjs').PageState} */
    const state = await read(evaluate, 'LF.state()');
    assert.equal(inPlay(state).room.id, room);
    const shot = await frame(page);
    assert.ok(shot.colors > 150, region + ': a painted frame, saw ' + shot.colors + ' colors');
    means[region] = shot.mean;
    tints[region] = await tint(page);
    /** @type {number} */
    const falling = await read(evaluate, 'LF.extensions.gx.count()');
    assert.ok(falling >= 3, region + ': weather "' + weather + '" is falling');
  }
  // Recognizable at a glance: the mean colors of any two regions differ plainly.
  let closest = Infinity,
    pair = '',
    forgeHollow = 0;
  for (let i = 0; i < REGIONS.length; i++) {
    for (let j = i + 1; j < REGIONS.length; j++) {
      const tintA = tints[REGIONS[i][0]],
        tintB = tints[REGIONS[j][0]],
        distance = Math.hypot(tintA[0] - tintB[0], tintA[1] - tintB[1], tintA[2] - tintB[2]);
      if (distance < closest) {
        closest = distance;
        pair = REGIONS[i][0] + ' and ' + REGIONS[j][0];
      }
      if (REGIONS[i][0] === 'cinderforge' && REGIONS[j][0] === 'hollow') forgeHollow = distance;
      assert.ok(
        distance > 12,
        REGIONS[i][0] + ' and ' + REGIONS[j][0] + ' look alike (distance ' + distance.toFixed(1) + ')',
      );
    }
  }
  console.log(
    '  gfx.world mean brightness: ' +
      REGIONS.map((region) => region[0] + ' ' + means[region[0]].toFixed(1)).join(', ') +
      '; closest two regions ' +
      closest.toFixed(1) +
      ' apart (' +
      pair +
      '); cinderforge and hollow ' +
      forgeHollow.toFixed(1) +
      ' apart; tints ' +
      REGIONS.map(
        (region) => region[0].slice(0, 2) + ' ' + tints[region[0]].map((channel) => channel.toFixed(0)).join('/'),
      ).join(', '),
  );
  // Second pass: the forge (soot-black iron, orange from below) and the Hollow (cold violet flagstones) were 15.7 apart and read as one place.
  assert.ok(
    forgeHollow > 22,
    'Cinderforge and the Hollow are told apart by tone (distance ' + forgeHollow.toFixed(1) + ')',
  );
  // Glimmerdeep is properly dark, and still not black.
  assert.ok(
    means.glimmerdeep < means.hearthglade * 0.75,
    'Glimmerdeep (' +
      means.glimmerdeep.toFixed(1) +
      ') is darker than Hearthglade (' +
      means.hearthglade.toFixed(1) +
      ')',
  );
  assert.ok(means.glimmerdeep > 8, 'Glimmerdeep stays readable: mean brightness ' + means.glimmerdeep.toFixed(1));

  // The figures, pickups and icons all draw from real sprites: the sheet reports nothing missing.
  /** @type {import('../../src/gfx/art/gx.debug.js').SheetItem[]} */
  const items = [];
  CLASSES.forEach((classId, row) => {
    for (let frameIndex = 0; frameIndex < 9; frameIndex++) {
      items.push([
        'hero',
        {
          heroClass: classId,
          cloak: frameIndex % 8,
          skin: frameIndex % 6,
          hair: frameIndex % 8,
          style: frameIndex % 4,
          frame: frameIndex,
        },
        40 + frameIndex * 60,
        60 + row * 70,
        1,
      ]);
    }
  });
  NPCS.forEach((npc, i) => items.push(['npc:' + npc, { frame: 0 }, 40 + i * 60, 280, 1]));
  PICKUPS.forEach((kind, i) => items.push(['pickup:' + kind, null, 40 + i * 40, 340, 1]));
  icons.forEach((id, i) => items.push([id, null, 30 + (i % 24) * 38, 400 + Math.floor(i / 24) * 40, 1]));
  const graphics = groupCaller(evaluate, 'gx');
  assert.deepEqual(await graphics((LF, sheet) => LF.extensions.gx.sheet(sheet), { items }), []);
  assert.ok((await frame(page)).colors > 300, 'the sheet is painted');

  // Every standard preset emits particles, and the pool holds at its cap with a screen full of them.
  await evaluate('LF.warp("zz_gx_stage", "default")');
  await evaluate('LF.step(5, false)');
  for (const id of STANDARD) {
    await evaluate('LF.extensions.gx.clear()');
    /** @type {number} */
    const emitted = await graphics((LF, preset) => LF.extensions.gx.emit(preset, 480, 280), id);
    assert.ok(emitted >= 1, 'preset ' + id + ' emits');
  }
  await evaluate('LF.step(2, true)');
  let particles = 0;
  for (let k = 0; k < 20 && particles < 3000; k++) {
    particles = await read(evaluate, 'LF.extensions.gx.fill("levelup", 40)');
  }
  assert.equal(particles, 3000, 'a screen full of particles stops at the pool size');
  await evaluate('LF.step(3, true)');
  assert.ok((await frame(page)).colors > 200);
  await evaluate('LF.extensions.gx.clear()');

  // The skin draws the kernel's sample menu.
  await evaluate('LF.extensions.kernel_ui.menu({ tab: 0 })');
  await evaluate('LF.step(5, true)');
  const menuFrame = await frame(page);
  assert.ok(menuFrame.colors > 150 && menuFrame.mean > 20, 'the menu is on screen in parchment');
  await evaluate('LF.extensions.kernel_ui.close("zz_kernel_menu")');

  // No error anywhere, and no fallback was used for a graphics id.
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  const own = new Set(
    STANDARD.map((id) => 'fx:' + id).concat(
      REGIONS.map((region) => 'tileset:' + region[0]),
      REGIONS.map((region) => 'weather:' + region[2]),
      ['skin:skin'],
    ),
  );
  /** @type {string[]} */
  const logged = await read(evaluate, 'LF.missing.slice()');
  const missing = logged.filter(
    (key) => own.has(key) || /^sprite:(hero$|npc:|pickup:|icon:|gx:|skin:)/.test(key) || /^fx:wx_/.test(key),
  );
  assert.deepEqual(missing, [], 'gfx ids that fell back');
}
