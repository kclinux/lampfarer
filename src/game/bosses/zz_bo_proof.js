// Runner proof (debug build only). The smallest boss that walks the whole of ARCHITECTURE 3.18: a sealed
// room, an intro cutscene by id, one telegraphed attack, a phase pip at 50%, the phase change, the death
// sequence, a defeat cutscene by id and the reward. Its room and its two little cutscenes are defined here.
import { defineBoss, defineRoom, defineFlags, defineStrings, defineCutscene } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Attack, hero, sfx, watchDeath, bossEnd } from './_common.js';

defineFlags(['boss.zz_bo_proof.seen', 'boss.zz_bo_proof.dead']);
defineStrings('en', { 'boss.zz_bo_proof.name': 'Proof Stone', 'boss.zz_bo_proof.title': 'A test of the boss runner' });
defineCutscene({
  id: 'zz_bo_proof_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'boss', duration: 0.6 },
    { do: 'title', text: 'Proof Stone', subtitle: 'A test of the boss runner', duration: 1 },
    { do: 'camera', to: 'hero', duration: 0.4 },
    { do: 'letterbox', on: false },
  ],
});
defineCutscene({
  id: 'zz_bo_proof_defeat',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'wait', duration: 0.5 },
    { do: 'letterbox', on: false },
  ],
});

const COLUMNS = 16;
const wall = '#'.repeat(COLUMNS),
  open = '#' + '.'.repeat(COLUMNS - 2) + '#';
defineRoom({
  id: 'zz_bo_proof',
  name: 'Proof Yard',
  region: 'hollow',
  w: COLUMNS,
  h: 12,
  layout: [wall, open, open, open, open, open, open, open, open, open, open, '#######..#######'],
  objects: [
    { type: 'exit', x: 7, y: 11, w: 2, h: 1, to: 'zz_bo_proof', spawn: 'default' },
    { type: 'boss', kind: 'zz_bo_proof', x: 7, y: 3 },
  ],
  spawns: { default: [7, 9] },
  props: { dark: 0.1, music: 'subboss', ambience: 'none', weather: 'none' },
  onEnter: null,
});

const HOLLOW = Palette.region('hollow');
/**
 * The proof boss's data (b.data), made in init.
 * @typedef {object} ProofData
 * @property {import('./_common.js').AttackSlot[]} atk the attack slots
 * @property {number} cd seconds to the next stomp
 * @property {number} phase the phase
 * @property {import('./_common.js').AttackSlot | null} current the last stomp
 * @property {(() => void) | null} [offDeath] lets go of the death watch
 */
defineBoss(
  'zz_bo_proof',
  /** @satisfies {import('../boss.js').BossDefinition<ProofData>} */ ({
    nameKey: 'boss.zz_bo_proof.name',
    titleKey: 'boss.zz_bo_proof.title',
    bars: [120],
    phaseAt: [0.5],
    r: 28,
    move: 'fixed',
    music: 'subboss',
    shadow: 26,
    intro: 'zz_bo_proof_intro',
    defeat: 'zz_bo_proof_defeat',
    barCutscenes: [],
    reward: { glim: 5 },
    init(boss) {
      boss.data = { atk: Attack.init(), cd: 1.5, phase: 1, current: null };
      watchDeath(boss);
    },
    update(boss, room, dt) {
      Attack.update(boss, dt);
      const data = boss.data;
      data.cd -= dt;
      const heroEntity = hero();
      if (data.cd <= 0 && heroEntity) {
        data.current = Attack.circle(boss, 'stomp', heroEntity.x, heroEntity.y, 60, data.phase > 1 ? 0.5 : 0.7, 10);
        data.cd = 2;
      }
    },
    fire(boss, slot) {
      if (slot.tag === 'stomp') sfx('boss_slam', slot.x, slot.y);
    },
    onPhase(boss, room, phase) {
      boss.data.phase = phase;
      Attack.cancelAll(boss);
    },
    onHit() {
      return 1;
    },
    onDeath(boss) {
      bossEnd(boss);
    },
    draw(ctx, boss) {
      const color =
        boss.flash > 0
          ? Paint.lighten(HOLLOW.light, 0.6)
          : boss.data && boss.data.phase > 1
            ? HOLLOW.accent
            : HOLLOW.light;
      Paint.shadow(ctx, boss.rx, boss.ry + 20, 30, 10);
      Paint.blob(ctx, boss.rx, boss.ry, boss.r, boss.r, color);
    },
  }),
);
