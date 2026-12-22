// Pickups (ARCHITECTURE 3.13): Glim, materials, health motes and keys on the floor. They scatter from where they
// dropped, then fly to the hero within the pull radius. A fixed pool of MAX_PICKUPS: nothing is allocated in play.
import { MAX_PICKUPS } from '../core/const.js';
import { Rng } from '../core/rng.js';
import { Cue } from '../core/cue.js';
import { Sprites } from '../gfx/sprites.js';
import { Particles } from '../gfx/particles.js';
import { ECONOMY } from '../world/economy.js';
import { Collide } from '../world/collide.js';
import { TUNING } from './stats.js';
import { Entities } from './entities.js';
import { Progress } from './progress.js';
import { TAU } from '../core/mathx.js';

/** @type {Readonly<Record<string, string>>} each pickup kind's color */
const COLOR = {
  glim: '#ffd77a',
  resin: '#c9853a',
  glass: '#8fd8ff',
  ore: '#ff8a4a',
  core: '#f4f0ff',
  health: '#ff6a7a',
  key: '#e8e0c0',
};
/** @type {Readonly<Record<string, string>>} each pickup kind's sprite key */
const SPRITE = {
  glim: 'pickup:glim',
  resin: 'pickup:resin',
  glass: 'pickup:glass',
  ore: 'pickup:ore',
  core: 'pickup:core',
  health: 'pickup:health',
  key: 'pickup:key',
};
/** @type {Readonly<Record<string, string>>} the sound of picking up a kind; 'pickup_res' for the kinds not listed */
const SFX = { glim: 'pickup_glim', health: 'pickup_health', key: 'pickup_key', core: 'pickup_core' };
// How a pickup draws: the plain object the renderer sorts and draws with the room's entities.
const VIEW = {
  /**
   * The sprite `pickup:<kind>` when it is registered; a plain circle in a build without it.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {Pickup} pickup the pickup
   */
  draw(ctx, pickup) {
    const key = SPRITE[pickup.kind];
    if (key !== undefined && Sprites.has(key)) {
      Sprites.draw(ctx, Sprites.get(key), pickup.rx, pickup.ry - pickup.height);
      return;
    }
    ctx.fillStyle = COLOR[pickup.kind] || '#fff';
    ctx.beginPath();
    ctx.arc(pickup.rx, pickup.ry - pickup.height, pickup.kind === 'glim' ? 3 : 4.5, 0, TAU);
    ctx.fill();
  },
  /**
   * A soft glow in the pickup's color.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {Pickup} pickup the pickup
   */
  drawGlow(ctx, pickup) {
    const sprite = Sprites.glow(COLOR[pickup.kind] || '#ffffff');
    ctx.globalAlpha = 0.6;
    ctx.drawImage(sprite.canvas, pickup.rx - 12, pickup.ry - pickup.height - 12, 24, 24);
    ctx.globalAlpha = 1;
  },
};
/**
 * A pickup on the floor: a slot of the fixed pool, drawn as a DrawItem. Every field is set again by spawn.
 * @typedef {object} Pickup
 * @property {boolean} on in use
 * @property {number} born its spawn order, so a full pool gives up its oldest
 * @property {typeof VIEW} def the draw hooks
 * @property {{ x: number, y: number, r: number, move: string }} mover the body that collides with the room
 * @property {string} kind 'glim', 'resin', 'glass', 'ore', 'core', 'health' or 'key'
 * @property {number} amount how much it holds
 * @property {number} x world x
 * @property {number} y world y
 * @property {number} px x at the start of the step
 * @property {number} py y at the start of the step
 * @property {number} rx x drawn this frame
 * @property {number} ry y drawn this frame
 * @property {number} vx velocity, px/s
 * @property {number} vy velocity, px/s
 * @property {number} age seconds on the floor
 * @property {number} height height of the hop, px
 * @property {number} shadow shadow radius
 * @property {boolean} hidden not drawn
 * @property {number} sortBias added to y when the layer is sorted
 * @property {null} light no light of its own
 */
/** @type {Pickup[]} */
const list = [];
for (let i = 0; i < MAX_PICKUPS; i++) {
  list.push({
    on: false,
    born: 0,
    def: VIEW,
    mover: { x: 0, y: 0, r: 4, move: 'fly' },
    kind: '',
    amount: 0,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    rx: 0,
    ry: 0,
    vx: 0,
    vy: 0,
    age: 0,
    height: 0,
    shadow: 3,
    hidden: false,
    sortBias: 0,
    light: null,
  });
}
let live = 0; // pool slots in use
// Spawns since the pool was last emptied. Each pickup keeps its number in `born`, so the oldest one on the floor is
// known whatever slot it holds; the count restarts with an empty pool, like entity ids with a room.
let spawned = 0;

/**
 * Gives the hero what a pickup holds, with its effect.
 * @param {Pickup} pickup the pickup
 */
function grant(pickup) {
  if (pickup.kind === 'health') {
    Progress.heal(ECONOMY.healthMote * pickup.amount);
    Particles.emit('pickup_health', pickup.x, pickup.y);
  } else if (pickup.kind === 'key') Progress.addKey(pickup.amount);
  else {
    Progress.addResource(pickup.kind, pickup.amount, 'pickup');
    Particles.emit(pickup.kind === 'glim' ? 'pickup_glim' : 'pickup_res', pickup.x, pickup.y);
  }
}

/** The pickup pool. */
export const Pickups = {
  /**
   * Drops a pickup at a point with a random scatter (Rng.game). When the pool is full, the oldest pickup on the floor
   * gives up its slot: it is granted at once, unless it is a health mote, which is dropped.
   * @param {string} kind 'glim' | 'resin' | 'glass' | 'ore' | 'core' | 'health' | 'key'
   * @param {number} x world x
   * @param {number} y world y
   * @param {number} [count] how much it holds; 1 when missing
   * @returns {Pickup} the pickup (a pool slot)
   */
  spawn(kind, x, y, count) {
    /** @type {Pickup | null} */
    let pickup = null;
    for (let i = 0; i < MAX_PICKUPS; i++) {
      if (!list[i].on) {
        pickup = list[i];
        break;
      }
    }
    if (!pickup) {
      pickup = list[0];
      for (let i = 1; i < MAX_PICKUPS; i++) if (list[i].born < pickup.born) pickup = list[i];
      if (pickup.kind !== 'health') grant(pickup);
      live--;
    }
    pickup.on = true;
    pickup.born = ++spawned;
    live++;
    pickup.kind = kind;
    pickup.amount = count === undefined ? 1 : count;
    pickup.x = x;
    pickup.y = y;
    pickup.px = x;
    pickup.py = y;
    pickup.rx = x;
    pickup.ry = y;
    const angle = Rng.game.next() * TAU,
      speed = 60 + Rng.game.next() * 80;
    pickup.vx = Math.cos(angle) * speed;
    pickup.vy = Math.sin(angle) * speed;
    pickup.age = 0;
    pickup.height = 0;
    pickup.shadow = 3;
    pickup.hidden = false;
    pickup.sortBias = 0;
    pickup.light = null;
    return pickup;
  },
  /**
   * @returns {number} the pickups on the floor
   * @testSeam
   */
  get count() {
    return live;
  },
  /**
   * Moves every pickup one step (ARCHITECTURE 2.5, step f): the hop, the pull toward the hero, the slide that slows
   * to a stop, and the grant when the hero touches it.
   * @param {number} dt seconds of room time
   */
  update(dt) {
    const hero = Entities.hero;
    for (let i = 0; i < MAX_PICKUPS; i++) {
      const pickup = list[i];
      if (!pickup.on) continue;
      pickup.px = pickup.x;
      pickup.py = pickup.y;
      pickup.age += dt;
      pickup.height = pickup.age < 0.4 ? Math.sin((pickup.age / 0.4) * Math.PI) * 10 : 0;
      const mover = pickup.mover;
      if (hero && !hero.dead && pickup.age > 0.35) {
        const dx = hero.x - pickup.x,
          dy = hero.y - pickup.y,
          distance = Math.sqrt(dx * dx + dy * dy) || 1;
        if (distance < hero.r + 6) {
          grant(pickup);
          Cue.sfx(SFX[pickup.kind] || 'pickup_res', pickup.x, pickup.y);
          pickup.on = false;
          live--;
          continue;
        }
        if (distance < TUNING.pickupPull) {
          const speed = 260 + (TUNING.pickupPull - distance) * 5;
          pickup.x += (dx / distance) * speed * dt;
          pickup.y += (dy / distance) * speed * dt;
          continue;
        }
      }
      if (pickup.vx !== 0 || pickup.vy !== 0) {
        mover.x = pickup.x;
        mover.y = pickup.y;
        Collide.move(mover, pickup.vx * dt, pickup.vy * dt);
        pickup.x = mover.x;
        pickup.y = mover.y;
        const decay = Math.exp(-6 * dt);
        pickup.vx *= decay;
        pickup.vy *= decay;
        if (pickup.vx * pickup.vx + pickup.vy * pickup.vy < 9) {
          pickup.vx = 0;
          pickup.vy = 0;
        }
      }
    }
  },
  /** The hero leaves the room: resources still on the floor are granted, health motes are not, and the pool empties. */
  leaveRoom() {
    for (let i = 0; i < MAX_PICKUPS; i++) {
      const pickup = list[i];
      if (!pickup.on) continue;
      if (pickup.kind !== 'health') grant(pickup);
      pickup.on = false;
    }
    live = 0;
    spawned = 0;
  },
  /** Empties the pool and grants nothing. */
  clear() {
    for (let i = 0; i < MAX_PICKUPS; i++) list[i].on = false;
    live = 0;
    spawned = 0;
  },
  /**
   * Appends the pickups on the floor to a list, for the renderer's sort.
   * @param {import('../gfx/renderer.js').DrawItem[]} items the list to fill
   * @param {number} count how many entries the list already holds
   * @returns {number} the new count
   */
  collect(items, count) {
    for (let i = 0; i < MAX_PICKUPS; i++) if (list[i].on) items[count++] = list[i];
    return count;
  },
};
