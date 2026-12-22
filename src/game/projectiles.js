// Projectiles (ARCHITECTURE 3.13): every shot, hero's and enemy's, in one pool of MAX_PROJECTILES (256). Each moves
// in sub-steps no longer than its radius, so nothing tunnels through a wall, a puzzle piece or an entity.
import { TILE, MAX_PROJECTILES } from '../core/const.js';
import { angleDifference, clamp, TAU } from '../core/mathx.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { Sprites } from '../gfx/sprites.js';
import { Particles } from '../gfx/particles.js';
import { Telegraph } from '../gfx/telegraph.js';
import { BLOCKS } from '../world/tiles.js';
import { TUNING } from './stats.js';
import { Entities } from './entities.js';
import { Combat } from './combat.js';

/** @typedef {import('./entities.js').Entity} Entity */
/** @typedef {import('./combat.js').HitStatus} HitStatus */
/** @typedef {import('../world/room.js').Room} Room */
/**
 * A projectile type (ARCHITECTURE 3.13), as defineProjectile registers it.
 * @typedef {object} ProjectileDefinition
 * @property {number} [radius] radius, px; 5 when left out
 * @property {string | null} [trail] the effect preset emitted every 0.03 s
 * @property {{ r: number, color?: string, i?: number, flicker?: number } | null} [light] the light it carries
 * @property {string} [hitFx] the effect of a hit
 * @property {string} [wallFx] the effect at a wall
 * @property {string} [wallSfx] the sound at a wall
 * @property {(ctx: CanvasRenderingContext2D, projectile: Projectile, alpha: number) => void} [draw] the sorted layer
 * @property {(ctx: CanvasRenderingContext2D, projectile: Projectile, alpha: number) => void} [drawGlow] the glow layer
 * @property {(ctx: CanvasRenderingContext2D, projectile: Projectile, alpha: number) => void} [drawOver] the layer over
 *   everything
 */
/**
 * A lob: target, flight time, hit radius.
 * @typedef {{ targetX: number, targetY: number, time: number, radius?: number }} ArcSpec
 */
/**
 * What Projectiles.fire takes (ARCHITECTURE 3.13). Only x, y and speed are needed.
 * @typedef {object} ProjectileSpec
 * @property {string} [type] the projectile id; the plain shot when empty
 * @property {string} [team] 'hero' or 'enemy'; 'enemy' when left out
 * @property {Entity | null} [src] who fired it
 * @property {number} x start x
 * @property {number} y start y
 * @property {number} [angle] direction, radians
 * @property {number} speed px/s
 * @property {number} [range] px; 9 tiles when left out
 * @property {number} [damage] damage
 * @property {number} [pierce] extra targets it passes through
 * @property {number} [bounce] wall bounces left
 * @property {boolean} [mirrors] true: reflects off mirrors
 * @property {boolean} [kindle] true: lights, burns and sets enemies alight
 * @property {boolean} [critical] true: a crit
 * @property {boolean} [puzzle] false: stops at a puzzle piece without acting on it
 * @property {number} [knockback] knockback speed; 120 when left out
 * @property {HitStatus | null} [status] the status a hit applies
 * @property {ArcSpec | null} [arc] lobbed over everything to a target
 * @property {number} [homing] turn rate toward the nearest target, rad/s
 * @property {((projectile: Projectile, target: Entity) => void) | null} [onHit] after each hit
 * @property {((projectile: Projectile, x: number, y: number) => void) | null} [onEnd] when it ends
 * @property {unknown} [data] free for the one who fired it
 */
/**
 * A projectile: one slot of the pool. fire() sets every field.
 * @typedef {object} Projectile
 * @property {boolean} on true while in flight
 * @property {number[]} hit ids of the entities it has hit
 * @property {string} type the projectile id
 * @property {ProjectileDefinition} def its type
 * @property {string} team 'hero' or 'enemy'
 * @property {Entity | null} src who fired it
 * @property {number} x world x
 * @property {number} y world y
 * @property {number} px x at the start of the step
 * @property {number} py y at the start of the step
 * @property {number} rx x drawn this frame
 * @property {number} ry y drawn this frame
 * @property {number} speed px/s
 * @property {number} angle radians
 * @property {number} vx velocity x
 * @property {number} vy velocity y
 * @property {number} left px of range left
 * @property {number} damage damage
 * @property {number} pierce extra targets left
 * @property {number} bounce wall bounces left
 * @property {boolean} mirrors reflects off mirrors
 * @property {boolean} kindle lights and burns
 * @property {boolean} critical a crit
 * @property {boolean} puzzle acts on puzzle pieces
 * @property {number} knockback knockback speed
 * @property {HitStatus | null} status the status a hit applies
 * @property {number} homing turn rate, rad/s
 * @property {((projectile: Projectile, target: Entity) => void) | null} onHit after each hit
 * @property {((projectile: Projectile, x: number, y: number) => void) | null} onEnd when it ends
 * @property {unknown} data free for the one who fired it
 * @property {number} radius radius
 * @property {ProjectileDefinition['light'] | null} light the light it carries
 * @property {number} age seconds in flight
 * @property {number} trailTimer seconds since the last trail puff
 * @property {number} lastTile the solid tile it last met, so it acts once per tile
 * @property {number} height height, px
 * @property {boolean} hidden true: not drawn
 * @property {number} shadow shadow radius
 * @property {number} sortBias added to y when the layer is sorted
 * @property {string} kind 'projectile'
 * @property {{ x0: number, y0: number, targetX: number, targetY: number, time: number, radius: number } | null} arc a
 *   lob in flight
 */

// The plain shot used when a spec names no type. The content sets register their own with defineProjectile.
/** @type {ProjectileDefinition} */
const PLAIN = {
  radius: 5,
  trail: null,
  light: null,
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw(ctx, projectile) {
    ctx.fillStyle = projectile.team === 'hero' ? '#ffe9b8' : '#ff8a70';
    ctx.beginPath();
    ctx.arc(projectile.rx, projectile.ry, projectile.radius * 0.8, 0, TAU);
    ctx.fill();
  },
  drawGlow(ctx, projectile) {
    const sprite = Sprites.glow(projectile.team === 'hero' ? '#ffb347' : '#ff5a3c');
    ctx.globalAlpha = 0.8;
    ctx.drawImage(
      sprite.canvas,
      projectile.rx - projectile.radius * 3,
      projectile.ry - projectile.radius * 3,
      projectile.radius * 6,
      projectile.radius * 6,
    );
    ctx.globalAlpha = 1;
  },
};
/** @type {Projectile[]} */
const list = [];
// A free slot holds only `on` and `hit`; fire() sets every other field before the slot is in flight, and nothing
// reads a slot whose `on` is false.
for (let i = 0; i < MAX_PROJECTILES; i++) {
  list.push(/** @type {Projectile} */ (/** @type {unknown} */ ({ on: false, hit: [] })));
}
let live = 0; // pool slots in use
// Reused objects, so a hit, a wall or a puzzle shot allocates nothing.
/** @type {import('./combat.js').HitInfo} */
const info = {
  kind: 'shot',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 0,
  critical: false,
  status: null,
  silent: false,
};
/** @type {HitStatus} */
const KINDLE = { burn: TUNING.kindleBurn };
/** @type {{ projectile: Projectile | null, target: Entity | null, x: number, y: number }} */
const hitEvent = { projectile: null, target: null, x: 0, y: 0 };
/** @type {{ projectile: Projectile | null, x: number, y: number, normalX: number, normalY: number }} */
const wallEvent = { projectile: null, x: 0, y: 0, normalX: 0, normalY: 0 };
/** @type {Extract<import('../world/room.js').RoomAction, { type: 'shot' }>} */
const shot = { type: 'shot', x: 0, y: 0, dir: 'n', kindle: false, prism: false };
/** @type {Readonly<Record<string, number>>} the angle a reflected shot leaves at, by the side it leaves from */
const DIR_ANGLE = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };

/**
 * Points a projectile along an angle at its own speed.
 * @param {Projectile} projectile the projectile
 * @param {number} angle the angle, radians
 */
function setAngle(projectile, angle) {
  projectile.angle = angle;
  projectile.vx = Math.cos(angle) * projectile.speed;
  projectile.vy = Math.sin(angle) * projectile.speed;
}
/**
 * Ends a projectile at x, y (with its wall effect and sound when it hit a wall) and runs its onEnd.
 * @param {Projectile} projectile the projectile
 * @param {number} x where it ended, x
 * @param {number} y where it ended, y
 * @param {boolean} wall true when it hit a wall
 */
function end(projectile, x, y, wall) {
  if (!projectile.on) return;
  projectile.on = false;
  live--;
  if (wall) {
    if (projectile.def.wallFx) Particles.emit(projectile.def.wallFx, x, y, { dir: projectile.angle + Math.PI });
    if (projectile.def.wallSfx) Cue.sfx(projectile.def.wallSfx, x, y);
  }
  if (projectile.onEnd) {
    try {
      projectile.onEnd(projectile, x, y);
    } catch (error) {
      Log.error('projectile onEnd failed: ' + messageOf(error), error);
    }
  }
}
/**
 * Damages an entity once per projectile.
 * @param {Projectile} projectile the projectile
 * @param {Entity} target the entity it touches
 * @returns {boolean} true when the projectile is spent (it has no pierce left)
 */
function hitEntity(projectile, target) {
  if (projectile.hit.indexOf(target.id) >= 0) return false;
  projectile.hit.push(target.id);
  info.src = projectile.src;
  info.x = projectile.x;
  info.y = projectile.y;
  info.dx = Math.cos(projectile.angle);
  info.dy = Math.sin(projectile.angle);
  info.knockback = projectile.knockback;
  info.critical = projectile.critical;
  info.status = projectile.status || (projectile.kindle && target.team === 'enemy' ? KINDLE : null);
  Combat.damage(target, projectile.damage, info);
  hitEvent.projectile = projectile;
  hitEvent.target = target;
  hitEvent.x = projectile.x;
  hitEvent.y = projectile.y;
  Events.emit('proj:hit', hitEvent);
  if (projectile.onHit) {
    try {
      projectile.onHit(projectile, target);
    } catch (err) {
      Log.error('projectile onHit failed: ' + messageOf(err), err);
    }
  }
  if (projectile.pierce > 0) {
    projectile.pierce--;
    return false;
  }
  return true;
}
/**
 * The way a shot went into tile (tileX, tileY) from tile (oldTileX, oldTileY), as the direction it travels: the face of the tile it
 * crossed (as the wall bounce picks its normal). Only across a corner, where it crossed two faces at once, the larger
 * part of its velocity decides.
 * @param {Projectile} projectile the projectile
 * @param {number} tileX the tile it entered, x
 * @param {number} tileY the tile it entered, y
 * @param {number} oldTileX the tile it came from, x
 * @param {number} oldTileY the tile it came from, y
 * @returns {'n' | 'e' | 's' | 'w'} the direction it travels
 */
function entryDir(projectile, tileX, tileY, oldTileX, oldTileY) {
  let alongX;
  if (oldTileX !== tileX && oldTileY === tileY) alongX = true;
  else if (oldTileY !== tileY && oldTileX === tileX) alongX = false;
  else alongX = Math.abs(projectile.vx) >= Math.abs(projectile.vy);
  if (alongX) {
    if (tileX !== oldTileX) return tileX > oldTileX ? 'e' : 'w';
    return projectile.vx > 0 ? 'e' : 'w';
  }
  if (tileY !== oldTileY) return tileY > oldTileY ? 's' : 'n';
  return projectile.vy > 0 ? 's' : 'n';
}
/**
 * One sub-step has moved a projectile to its x, y: walls, puzzle pieces and entities.
 * @param {Projectile} projectile the projectile
 * @param {number} oldX x before the sub-step
 * @param {number} oldY y before the sub-step
 * @param {Room} room the room in play
 * @returns {boolean} true if the projectile ended
 */
function collide(projectile, oldX, oldY, room) {
  const tileX = Math.floor(projectile.x / TILE),
    tileY = Math.floor(projectile.y / TILE);
  const inside = tileX >= 0 && tileY >= 0 && tileX < room.width && tileY < room.height;
  const tileHit = !inside || BLOCKS.shot[room.puzzle.tiles[tileY * room.width + tileX]] === 1;
  if (tileHit) {
    const oldTileX = Math.floor(oldX / TILE),
      oldTileY = Math.floor(oldY / TILE);
    wallEvent.projectile = projectile;
    wallEvent.x = projectile.x;
    wallEvent.y = projectile.y;
    wallEvent.normalX = tileX !== oldTileX ? (tileX > oldTileX ? -1 : 1) : 0;
    wallEvent.normalY = tileX === oldTileX ? (tileY > oldTileY ? -1 : 1) : 0;
    Events.emit('proj:wall', wallEvent);
    if (projectile.bounce > 0 && inside) {
      projectile.bounce--;
      projectile.x = oldX;
      projectile.y = oldY;
      if (tileX !== oldTileX) projectile.vx = -projectile.vx;
      if (tileY !== oldTileY) projectile.vy = -projectile.vy;
      projectile.angle = Math.atan2(projectile.vy, projectile.vx);
      if (projectile.def.wallFx) Particles.emit(projectile.def.wallFx, oldX, oldY, { dir: projectile.angle });
      return false;
    }
    end(projectile, oldX, oldY, true);
    return true;
  }
  const idx = tileY * room.width + tileX;
  if ((room.puzzle.solidAt[idx] >= 0 || room.extra[idx] > 0) && projectile.lastTile !== idx) {
    projectile.lastTile = idx;
    const struck = room.objectAt(tileX, tileY);
    let result = 'stop';
    /** @type {string | null} */
    let dir = null;
    if (struck && struck.record && struck.record.type !== 'static') {
      // A shot fired with puzzle false (ARCHITECTURE 3.13) stops at the piece without acting on it.
      if (projectile.team === 'hero' && projectile.puzzle) {
        shot.x = tileX;
        shot.y = tileY;
        shot.dir = entryDir(projectile, tileX, tileY, Math.floor(oldX / TILE), Math.floor(oldY / TILE));
        shot.kindle = projectile.kindle;
        shot.prism = projectile.mirrors;
        room.act(shot);
        result = room.shotResult.result;
        dir = room.shotResult.dir;
      }
    } else if (struck && struck.def && struck.def.onShot) {
      try {
        result = struck.def.onShot(struck, room, projectile) || 'stop';
      } catch (error) {
        Log.error('onShot of "' + struck.type + '" failed: ' + messageOf(error), error);
      }
    }
    if (result === 'reflect') {
      projectile.x = (tileX + 0.5) * TILE;
      projectile.y = (tileY + 0.5) * TILE;
      setAngle(projectile, dir && DIR_ANGLE[dir] !== undefined ? DIR_ANGLE[dir] : projectile.angle + Math.PI);
      projectile.hit.length = 0;
      Particles.emit('reflect', projectile.x, projectile.y);
      return false;
    }
    if (result !== 'pass') {
      end(projectile, oldX, oldY, true);
      return true;
    }
  } else if (room.puzzle.solidAt[idx] < 0) projectile.lastTile = -1;
  // entities
  if (projectile.team === 'hero') {
    const enemies = Entities.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const entity = enemies[i];
      if (entity.dead || entity.spawning > 0) continue;
      const dx = entity.x - projectile.x,
        dy = entity.y - projectile.y,
        reach = entity.r + projectile.radius;
      if (dx * dx + dy * dy < reach * reach && hitEntity(projectile, entity)) {
        end(projectile, projectile.x, projectile.y, false);
        return true;
      }
    }
  } else {
    const hero = Entities.hero;
    if (hero && !hero.dead) {
      const dx = hero.x - projectile.x,
        dy = hero.y - projectile.y,
        reach = hero.r + projectile.radius;
      if (dx * dx + dy * dy < reach * reach && hero.invuln <= 0 && hitEntity(projectile, hero)) {
        end(projectile, projectile.x, projectile.y, false);
        return true;
      }
    }
  }
  return false;
}

/** The projectile pool. */
export const Projectiles = {
  /**
   * Fires a projectile. An enemy shot's speed is capped at TUNING.enemyShotMax unless it arcs; an arcing shot lands
   * at its target after `arc.time` and hurts everything within `arc.radius`, with a telegraph on the spot.
   * @param {ProjectileSpec} spec { x, y, angle, speed, range?, damage?, team?, src?, type?, pierce?, bounce?, mirrors?,
   *   kindle?, critical?, puzzle?, knockback?, status?, homing?, onHit?, onEnd?, data?, arc? } as ARCHITECTURE 3.13
   *   lists them
   * @returns {Projectile | null} the projectile (a pool slot), or null when the pool is full
   */
  fire(spec) {
    /** @type {Projectile | null} */
    let projectile = null;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      if (!list[i].on) {
        projectile = list[i];
        break;
      }
    }
    if (!projectile) return null;
    /** @type {ProjectileDefinition | undefined} */
    let definition = PLAIN;
    if (spec.type) {
      definition = Registry.get('projectile', spec.type);
      if (!definition) {
        Log.missing('projectile', spec.type);
        definition = PLAIN;
      }
    }
    projectile.on = true;
    live++;
    projectile.type = spec.type || '';
    projectile.def = definition;
    projectile.team = spec.team || 'enemy';
    projectile.src = spec.src || null;
    projectile.x = spec.x;
    projectile.y = spec.y;
    projectile.px = projectile.x;
    projectile.py = projectile.y;
    projectile.rx = projectile.x;
    projectile.ry = projectile.y;
    projectile.speed =
      projectile.team === 'enemy' && !spec.arc ? Math.min(spec.speed, TUNING.enemyShotMax) : spec.speed;
    setAngle(projectile, spec.angle || 0);
    projectile.left = spec.range === undefined ? 9 * TILE : spec.range;
    projectile.damage = spec.damage || 0;
    projectile.pierce = spec.pierce || 0;
    projectile.bounce = spec.bounce || 0;
    projectile.mirrors = spec.mirrors === true;
    projectile.kindle = spec.kindle === true;
    projectile.critical = spec.critical === true;
    projectile.puzzle = spec.puzzle !== false;
    projectile.knockback = spec.knockback === undefined ? 120 : spec.knockback;
    projectile.status = spec.status || null;
    projectile.homing = spec.homing || 0;
    projectile.onHit = spec.onHit || null;
    projectile.onEnd = spec.onEnd || null;
    projectile.data = spec.data === undefined ? null : spec.data;
    projectile.radius = definition.radius === undefined ? 5 : definition.radius;
    projectile.light = definition.light || null;
    projectile.age = 0;
    projectile.trailTimer = 0;
    projectile.lastTile = -1;
    projectile.height = 0;
    projectile.hit.length = 0;
    projectile.hidden = false;
    projectile.shadow = 0;
    projectile.sortBias = 0;
    projectile.kind = 'projectile';
    projectile.arc = null;
    if (spec.arc) {
      projectile.arc = {
        x0: projectile.x,
        y0: projectile.y,
        targetX: spec.arc.targetX,
        targetY: spec.arc.targetY,
        time: Math.max(0.05, spec.arc.time),
        radius: spec.arc.radius || 40,
      };
      // Only enemies and bosses lob arcing shots, so the telegraph keeps its default danger color and sound.
      Telegraph.circle(spec.arc.targetX, spec.arc.targetY, projectile.arc.radius, projectile.arc.time);
    }
    return projectile;
  },
  /**
   * Turns a projectile back: a new owner and direction, and at least 6 tiles of range left (Bulwark, shields).
   * @param {Projectile | null} projectile the projectile
   * @param {string} team its new team, 'hero' or 'enemy'
   * @param {number} angle its new direction in radians
   */
  reflect(projectile, team, angle) {
    if (!projectile || !projectile.on) return;
    projectile.team = team;
    projectile.hit.length = 0;
    projectile.lastTile = -1;
    projectile.left = Math.max(projectile.left, 6 * TILE);
    setAngle(projectile, angle);
  },
  /**
   * Removes projectiles at once, with no effect and no onEnd.
   * @param {string} [team] only this team's; every projectile when missing
   */
  clear(team) {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const projectile = list[i];
      if (projectile.on && (!team || projectile.team === team)) {
        projectile.on = false;
        live--;
      }
    }
  },
  /**
   * Calls a function for each live projectile.
   * @param {string | null} team only this team's; every projectile when falsy
   * @param {(projectile: Projectile) => void} fn called with each one
   */
  each(team, fn) {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const projectile = list[i];
      if (projectile.on && (!team || projectile.team === team)) fn(projectile);
    }
  },
  /** @returns {number} the live projectiles */
  get count() {
    return live;
  },
  /**
   * Moves every projectile one step (ARCHITECTURE 2.5, step d): arcs, homing, the sub-stepped flight with its walls,
   * puzzle pieces and hits, the range limit, and the trail.
   * @param {number} dt seconds of room time
   * @param {Room | null} room the room in play
   */
  update(dt, room) {
    if (!room || dt <= 0) return;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const projectile = list[i];
      if (!projectile.on) continue;
      projectile.px = projectile.x;
      projectile.py = projectile.y;
      projectile.age += dt;
      if (projectile.arc) {
        const arc = projectile.arc,
          progress = Math.min(1, projectile.age / arc.time);
        projectile.x = arc.x0 + (arc.targetX - arc.x0) * progress;
        projectile.y = arc.y0 + (arc.targetY - arc.y0) * progress;
        projectile.height = Math.sin(progress * Math.PI) * 60;
        if (progress >= 1) {
          info.kind = 'shot';
          Combat.hitArea(
            arc.targetX,
            arc.targetY,
            arc.radius,
            projectile.damage,
            { kind: 'shot', src: projectile.src, knockback: projectile.knockback, status: projectile.status },
            projectile.team === 'hero' ? 'enemy' : 'hero',
          );
          end(projectile, arc.targetX, arc.targetY, true);
        }
        continue;
      }
      if (projectile.homing > 0) {
        const target =
          projectile.team === 'hero' ? Entities.nearest(projectile.x, projectile.y, 'enemy', 6 * TILE) : Entities.hero;
        if (target && !target.dead) {
          const turnBy = angleDifference(
              projectile.angle,
              Math.atan2(target.y - projectile.y, target.x - projectile.x),
            ),
            turn = projectile.homing * dt;
          setAngle(projectile, projectile.angle + clamp(turnBy, -turn, turn));
        }
      }
      const distance = projectile.speed * dt,
        steps = Math.max(1, Math.ceil(distance / Math.max(2, projectile.radius)));
      let ended = false;
      for (let step = 0; step < steps && !ended; step++) {
        const oldX = projectile.x,
          oldY = projectile.y;
        projectile.x += (projectile.vx * dt) / steps;
        projectile.y += (projectile.vy * dt) / steps;
        projectile.left -= distance / steps;
        ended = collide(projectile, oldX, oldY, room);
        if (!ended && projectile.left <= 0) {
          end(projectile, projectile.x, projectile.y, false);
          ended = true;
        }
      }
      if (!ended && projectile.def.trail) {
        projectile.trailTimer += dt;
        if (projectile.trailTimer >= 0.03) {
          projectile.trailTimer = 0;
          Particles.emit(projectile.def.trail, projectile.x, projectile.y, { dir: projectile.angle + Math.PI });
        }
      }
    }
  },
  /**
   * Appends the live projectiles to the frame's draw list.
   * @param {import('../gfx/renderer.js').DrawItem[]} items the list to fill
   * @param {number} count how many entries the list already holds
   * @returns {number} the new count
   */
  collect(items, count) {
    for (let i = 0; i < MAX_PROJECTILES; i++) if (list[i].on) items[count++] = list[i];
    return count;
  },
};
