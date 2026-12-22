// Every row of the DESIGN 6.3 table, the beam rules, both mirror maps, ice (6.4), the relic
// effects (6.5), and the contract of ARCHITECTURE 3.15, checked against src/world/puzzle-core.js.
// Run: node --test tests/unit/kernel.puzzle-core.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import * as Puzzle from '../../src/world/puzzle-core.js';

/** @typedef {import('../../src/world/puzzle-core.js').State} State */
/** @typedef {import('../../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */
/** @typedef {Parameters<typeof Puzzle.apply>[1]} Action */
/** @typedef {import('../../src/world/puzzle-core.js').PuzzleRecord} PuzzleRecord */
/** @typedef {import('../../src/world/puzzle-core.js').ObjectSpec} ObjectSpec */
/** @typedef {import('../../src/world/puzzle-core.js').LegendEntry} LegendEntry */
/** @typedef {import('../../src/world/puzzle-core.js').PuzzleEvent} PuzzleEvent */
/** @typedef {Parameters<typeof Puzzle.createState>[1]} StateOptions */

// ---------------------------------------------------------------- helpers

// Builds a room definition from layout rows. '@' marks the default spawn (a floor tile).
/** @type {(rows: string[], extra?: Partial<RoomDefinition>) => RoomDefinition} */
function room(rows, extra = {}) {
  let spawn = [0, 0];
  const layout = rows.map((row, y) => {
    const x = row.indexOf('@');
    if (x >= 0) spawn = [x, y];
    return row.replace('@', '.');
  });
  return Object.assign(
    {
      id: 'zz_t',
      name: 'Test',
      region: 'thornwood',
      w: layout[0].length,
      h: layout.length,
      layout,
      spawns: { default: spawn },
    },
    extra,
  );
}
// A puzzle with only its goal: these tests never read its kind or solved flag.
/** @type {(goal: string) => NonNullable<RoomDefinition['puzzle']>} */
const goalOnly = (goal) => ({ kind: 'mixed', goal, solvedFlag: 'zz_t.solved' });
/** @type {(rows: string[], extra?: Partial<RoomDefinition>, options?: StateOptions) => State} */
const makeState = (rows, extra, options) => Puzzle.createState(room(rows, extra), options);
/** @type {(spec: ObjectSpec, tile?: string) => LegendEntry} */
const legendEntry = (spec, tile = 'floor') => ({ tile, obj: spec });
const KINDLE = { relics: { kindle: true } };
const ALL = { relics: { kindle: true, windstep: true, prism: true } };

/**
 * Whether a record is of a kind.
 * @template {PuzzleRecord['type']} T
 * @param {PuzzleRecord} record the record
 * @param {T} type the kind
 * @returns {record is Extract<PuzzleRecord, { type: T }>} true when it is
 */
const isKind = (record, type) => record.type === type;
/**
 * The records of one kind.
 * @template {PuzzleRecord['type']} T
 * @param {State} state the state
 * @param {T} type the kind
 * @returns {Extract<PuzzleRecord, { type: T }>[]} the records, in state order
 */
const ofType = (state, type) => state.objects.filter((record) => isKind(record, type));
/**
 * The record of a kind on a tile.
 * @template {PuzzleRecord['type']} T
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {T} type its kind
 * @returns {Extract<PuzzleRecord, { type: T }>} the record
 */
function recordAt(state, x, y, type) {
  const record = ofType(state, type).find((candidate) => candidate.x === x && candidate.y === y);
  assert.ok(record, 'no ' + type + ' at ' + x + ',' + y);
  return record;
}
/**
 * The record at an index, of the kind the test put there.
 * @template {PuzzleRecord['type']} T
 * @param {State} state the state
 * @param {number} index its index
 * @param {T} type its kind
 * @returns {Extract<PuzzleRecord, { type: T }>} the record
 */
function recordNo(state, index, type) {
  const record = state.objects[index];
  assert.ok(isKind(record, type), 'record ' + index + ' is no ' + type);
  return record;
}
/** @typedef {ReturnType<typeof Puzzle.apply>} Events */

// The helpers below read the events of an action the test knows to be legal (apply answers null for any other).
const names = (/** @type {Events} */ events) => /** @type {PuzzleEvent[]} */ (events).map((event) => event.type);
/**
 * Whether an event is of a name.
 * @template {PuzzleEvent['type']} T
 * @param {PuzzleEvent} event the event
 * @param {T} type the name
 * @returns {event is Extract<PuzzleEvent, { type: T }>} true when it is
 */
const isEvent = (event, type) => event.type === type;
/**
 * The first event of one name.
 * @template {PuzzleEvent['type']} T
 * @param {Events} events the events
 * @param {T} type the name
 * @returns {Extract<PuzzleEvent, { type: T }> | undefined} the event, or undefined when there is none
 */
const find = (events, type) => /** @type {PuzzleEvent[]} */ (events).find((event) => isEvent(event, type));
// An event as a plain record, for a table of fields that only some kinds have (the others read as undefined).
/** @type {(event: PuzzleEvent) => Readonly<Record<string, unknown>>} */
const eventFields = (event) => event;
/** @type {(state: State, x: number, y: number) => number} */
const tileAt = (state, x, y) => state.tiles[y * state.width + x];
/** @type {(state: State, x: number, y: number) => boolean} */
const solid = (state, x, y) => state.solidAt[y * state.width + x] >= 0;

// A plain copy of every field, for deep comparison.
/** @type {(state: State) => Record<string, unknown>} */
function snap(state) {
  return {
    width: state.width,
    height: state.height,
    tiles: Array.from(state.tiles),
    tiles0: Array.from(state.tiles0),
    objects: state.objects.map((record) => Object.assign({}, record)),
    solidAt: Array.from(state.solidAt),
    floorAt: Array.from(state.floorAt),
    groups: state.groups.slice(),
    signals: Array.from(state.signals),
    external: Object.assign({}, state.external),
    beams: state.beams.map((beam) => Object.assign({}, beam)),
    player: Object.assign({}, state.player),
    relics: Object.assign({}, state.relics),
    goal: state.goal.slice(),
    solved: state.solved,
    unstable: state.unstable,
    time: state.time,
  };
}

// A small fixed-seed generator for the property tests (no Math.random anywhere).
/** @type {(seed: number) => () => number} */
function lcg(seed) {
  let seedState = seed >>> 0;
  return () => {
    seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
    return seedState / 4294967296;
  };
}

// ---------------------------------------------------------------- constants (3.15, DESIGN 6.1)

test('constants: tile ids, chars, names and the walk, shot, beam and gap tables match DESIGN 6.1', () => {
  assert.deepEqual(Puzzle.Tile, {
    VOID: 0,
    WALL: 1,
    FLOOR: 2,
    FLOOR2: 3,
    PIT: 4,
    WATER: 5,
    LAVA: 6,
    ICE: 7,
    BRIDGE: 8,
    PILLAR: 9,
  });
  assert.deepEqual(Puzzle.TILE_CHARS, {
    ' ': 0,
    '#': 1,
    '.': 2,
    ',': 3,
    'o': 4,
    '~': 5,
    'L': 6,
    'i': 7,
    '=': 8,
    'T': 9,
  });
  assert.deepEqual(Puzzle.TILE_NAMES, [
    'void',
    'wall',
    'floor',
    'floor2',
    'pit',
    'water',
    'lava',
    'ice',
    'bridge',
    'pillar',
  ]);
  //            name      walk   shots  beams  gap
  const table = {
    wall: [false, false, false, false],
    floor: [true, true, true, false],
    floor2: [true, true, true, false],
    pit: [false, true, true, true],
    water: [false, true, true, true],
    lava: [false, true, true, true],
    ice: [true, true, true, false],
    bridge: [true, true, true, false],
    pillar: [false, false, false, false],
    void: [false, false, false, false],
  };
  for (const [name, [walk, shot, beam, gap]] of Object.entries(table)) {
    const id = Puzzle.TILE_NAMES.indexOf(name);
    assert.equal(Puzzle.TILE_WALK[id], walk, name + ' walk');
    assert.equal(Puzzle.TILE_SHOT[id], shot, name + ' shot');
    assert.equal(Puzzle.TILE_BEAM[id], beam, name + ' beam');
    assert.equal(Puzzle.TILE_GAP[id], gap, name + ' gap');
  }
});

test('constants: the numbers and the mirror maps are the ones 3.15 and DESIGN 6.3 give', () => {
  assert.equal(Puzzle.BLINK_MAX_GAP, 3);
  assert.equal(Puzzle.MAX_BEAM, 60);
  assert.equal(Puzzle.MAX_PUZZLE_SHOT, 7);
  assert.deepEqual(Puzzle.ACTION_TIME, {
    step: 0.25,
    push: 0.55,
    blink: 0.3,
    flip: 0.2,
    shoot: 0.35,
    wait: 0.25,
    reset: 0.5,
  });
  assert.deepEqual(Puzzle.MIRROR, {
    '/': { 'e': 'n', 'n': 'e', 'w': 's', 's': 'w' },
    '\\': { 'e': 's', 's': 'e', 'w': 'n', 'n': 'w' },
  });
});

test('constants: the default legend maps the DESIGN 6.1 shorthands, floor underneath', () => {
  const want = {
    'B': { type: 'block' },
    'P': { type: 'plate', group: 'A' },
    'G': { type: 'gate', group: 'A' },
    'S': { type: 'switch', group: 'A', mode: 'toggle' },
    'F': { type: 'brazier', group: 'A' },
    '%': { type: 'bramble' },
    'M': { type: 'mirror', orient: '/' },
    'W': { type: 'mirror', orient: '\\' },
    'C': { type: 'chest' },
    'p': { type: 'pot' },
    'n': { type: 'node' },
    't': { type: 'torch' },
    'R': { type: 'reset' },
    'Y': { type: 'waystone' },
    'x': { type: 'moth' },
  };
  assert.deepEqual(Object.keys(Puzzle.DEFAULT_LEGEND).sort(), Object.keys(want).sort());
  for (const [symbol, object] of Object.entries(want)) {
    assert.deepEqual(
      Puzzle.DEFAULT_LEGEND[/** @type {keyof typeof Puzzle.DEFAULT_LEGEND} */ (symbol)],
      { tile: 'floor', obj: object },
      symbol,
    );
  }
});

test('constants: the exported tables cannot be changed by a caller', () => {
  assert.ok(Object.isFrozen(Puzzle.ACTION_TIME) && Object.isFrozen(Puzzle.Tile) && Object.isFrozen(Puzzle.MIRROR['/']));
  assert.ok(
    Object.isFrozen(Puzzle.DEFAULT_LEGEND) &&
      Object.isFrozen(Puzzle.DEFAULT_LEGEND.P.obj) &&
      Object.isFrozen(Puzzle.TILE_WALK),
  );
  assert.throws(() => {
    'use strict';
    // Read-only in its type: the write is made anyway, to see the freeze refuse it.
    /** @type {{ step: number }} */ (Puzzle.ACTION_TIME).step = 9;
  });
});

test('the module exports exactly the names of 3.15', () => {
  assert.deepEqual(
    Object.keys(Puzzle).sort(),
    [
      'ACTION_TIME',
      'BLINK_MAX_GAP',
      'DEFAULT_LEGEND',
      'MAX_BEAM',
      'MAX_PUZZLE_SHOT',
      'MIRROR',
      'TILE_BEAM',
      'TILE_CHARS',
      'TILE_GAP',
      'TILE_NAMES',
      'TILE_SHOT',
      'TILE_WALK',
      'Tile',
      'actions',
      'apply',
      'blinkDest',
      'canPush',
      'cloneState',
      'createState',
      'douseGroup',
      'flipMirror',
      'hashState',
      'movePlayer',
      'parseRoom',
      'placePlayer',
      'reset',
      'setExternal',
      'setRelics',
      'setStatic',
      'setTileAt',
      'shotHit',
      'signal',
      'slideDest',
      'tick',
      'traceBeam',
      'traceShot',
      'tryPush',
      'walkable',
    ].sort(),
  );
});

// ---------------------------------------------------------------- parseRoom (3.15, 4.1)

test('parseRoom: tiles come from the layout and objects from the legend, row by row, then definition.objects', () => {
  const definition = room(['#####', '#B,P#', '#o~L#', '#i=T#', '## ##'], {
    objects: [
      { type: 'exit', x: 0, y: 1, w: 1, h: 1, to: 'zz_b', spawn: 'e' },
      { type: 'sign', x: 2, y: 1, text: 'Hello.' },
    ],
  });
  const parsed = Puzzle.parseRoom(definition);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.width, 5);
  assert.equal(parsed.height, 5);
  assert.ok(parsed.tiles instanceof Uint8Array);
  const Tile = Puzzle.Tile;
  assert.deepEqual(Array.from(parsed.tiles), [
    Tile.WALL,
    Tile.WALL,
    Tile.WALL,
    Tile.WALL,
    Tile.WALL,
    Tile.WALL,
    Tile.FLOOR,
    Tile.FLOOR2,
    Tile.FLOOR,
    Tile.WALL,
    Tile.WALL,
    Tile.PIT,
    Tile.WATER,
    Tile.LAVA,
    Tile.WALL,
    Tile.WALL,
    Tile.ICE,
    Tile.BRIDGE,
    Tile.PILLAR,
    Tile.WALL,
    Tile.WALL,
    Tile.WALL,
    Tile.VOID,
    Tile.WALL,
    Tile.WALL,
  ]);
  assert.deepEqual(
    parsed.objects.map((object) => object.type + '@' + object.x + ',' + object.y),
    ['block@1,1', 'plate@3,1', 'exit@0,1', 'sign@2,1'],
  );
  assert.equal(parsed.objects[1].group, 'A');
  assert.deepEqual(Object.keys(parsed).sort(), ['errors', 'height', 'objects', 'tiles', 'width']);
});

test('parseRoom: a room legend adds characters and may replace a default shorthand', () => {
  const definition = room(['#####', '#aS.#', '#####'], {
    legend: {
      'a': legendEntry({ type: 'plate', group: 'B' }, 'floor2'),
      'S': legendEntry({ type: 'switch', group: 'Z', mode: 'timed', time: 3 }),
    },
  });
  const parsed = Puzzle.parseRoom(definition);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.tiles[1 * 5 + 1], Puzzle.Tile.FLOOR2);
  assert.deepEqual(parsed.objects[0], { type: 'plate', group: 'B', x: 1, y: 1 });
  assert.deepEqual(parsed.objects[1], { type: 'switch', group: 'Z', mode: 'timed', time: 3, x: 2, y: 1 });
});

test('parseRoom: an objects entry with the same type and tile as a layout object merges into it', () => {
  const definition = room(['#####', '#C.C#', '#####'], {
    objects: [
      { type: 'chest', x: 1, y: 1, loot: { glim: 5 } },
      { type: 'sign', x: 2, y: 1, text: 'x' },
    ],
  });
  const parsed = Puzzle.parseRoom(definition);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.objects.length, 3);
  assert.deepEqual(parsed.objects[0], { type: 'chest', x: 1, y: 1, loot: { glim: 5 } });
  assert.deepEqual(parsed.objects[1], { type: 'chest', x: 3, y: 1 });
  assert.equal(parsed.objects[2].type, 'sign');
});

test('parseRoom: reports a bad row length, a bad row count, an unknown char, an object outside the room and two solids on a tile', () => {
  /** @type {(definition: RoomDefinition, pattern: RegExp) => void} */
  const has = (definition, pattern) =>
    assert.ok(
      Puzzle.parseRoom(definition).errors.some((error) => pattern.test(error)),
      String(pattern) + ' not in ' + JSON.stringify(Puzzle.parseRoom(definition).errors),
    );
  has(Object.assign(room(['#####', '#..#', '#####'])), /row 1 has 4 chars, w is 5/);
  has(Object.assign(room(['#####', '#...#']), { h: 3 }), /layout has 2 rows, h is 3/);
  has(room(['#####', '#.?.#', '#####']), /unknown char '\?' at 2,1/);
  has(
    room(['#####', '#...#', '#####'], { objects: [{ type: 'chest', x: 5, y: 1 }] }),
    /chest at 5,1 is outside the room/,
  );
  has(
    room(['#####', '#...#', '#####'], { objects: [{ type: 'exit', x: 4, y: 2, w: 2, h: 1, to: 'a', spawn: 'b' }] }),
    /exit at 4,2 is outside the room/,
  );
  has(
    room(['#####', '#B..#', '#####'], { objects: [{ type: 'chest', x: 1, y: 1 }] }),
    /two solids on 1,1: block and chest/,
  );
  has(
    room(['#####', '#...#', '#####'], { legend: { 'q': { tile: 'marsh' } }, layout: ['#####', '#.q.#', '#####'] }),
    /unknown tile 'marsh'/,
  );
});

test('parseRoom: one solid per tile on floor, floor2 or bridge; only a block may start on ice (4.1)', () => {
  /** @type {(rows: string[], extra?: Partial<RoomDefinition>) => string[]} */
  const errors = (rows, extra) => Puzzle.parseRoom(room(rows, extra)).errors;
  const leg = {
    'b': legendEntry({ type: 'block' }, 'ice'),
    'c': legendEntry({ type: 'chest' }, 'ice'),
    'w': legendEntry({ type: 'switch' }, 'water'),
    'q': legendEntry({ type: 'plate' }, 'ice'),
    'f': legendEntry({ type: 'block' }, 'floor2'),
    'e': legendEntry({ type: 'chest' }, 'bridge'),
  };
  assert.deepEqual(errors(['#####', '#bfe#', '#####'], { legend: leg }), []);
  assert.ok(
    errors(['#####', '#.c.#', '#####'], { legend: leg }).some((error) => /chest at 2,1 sits on 'ice'/.test(error)),
  );
  assert.ok(
    errors(['#####', '#.w.#', '#####'], { legend: leg }).some((error) => /switch at 2,1 sits on 'water'/.test(error)),
  );
  assert.ok(
    errors(['#####', '#.q.#', '#####'], { legend: leg }).some((error) => /plate at 2,1 sits on 'ice'/.test(error)),
  );
  // A plate under a block is one floor object and one solid: allowed.
  assert.deepEqual(errors(['#####', '#.P.#', '#####'], { objects: [{ type: 'block', x: 2, y: 1 }] }), []);
});

test('parseRoom and createState never throw, whatever they are given', () => {
  // Definitions the type forbids, as a broken room file could hold them.
  const junk = /** @type {RoomDefinition[]} */ ([
    undefined,
    null,
    0,
    'room',
    [],
    {},
    { w: 3 },
    { w: 3, h: 2, layout: 7 },
    { w: -1, h: 1e9, layout: [] },
    {
      w: 2,
      h: 1,
      layout: [null],
      objects: [null, 5, { type: 9 }, { type: 'block' }, { type: 'block', x: 'a', y: {} }],
    },
    { w: 2, h: 1, layout: ['..'], legend: 5, objects: 'no', spawns: 3, puzzle: 'x' },
    { w: 2, h: 1, layout: ['..'], spawns: { default: ['a', null] }, puzzle: { goal: 7 } },
    { w: 2, h: 1, layout: ['zz'], legend: { 'z': null } },
    { w: 2, h: 1, layout: ['zz'], legend: { 'z': { tile: 'floor', obj: 3 } } },
  ]);
  // Options the type forbids, as a careless caller could pass them.
  const badOptions = /** @type {Parameters<typeof Puzzle.createState>[1]} */ (
    /** @type {unknown} */ ({ relics: 4, flags: 'x', external: [], spawn: {} })
  );
  for (const definition of junk) {
    let parsed = /** @type {ReturnType<typeof Puzzle.parseRoom> | undefined} */ (undefined),
      made = /** @type {State | undefined} */ (undefined);
    assert.doesNotThrow(() => {
      parsed = Puzzle.parseRoom(definition);
    });
    assert.ok(parsed);
    assert.ok(Array.isArray(parsed.errors) && parsed.tiles.length === parsed.width * parsed.height);
    assert.doesNotThrow(() => {
      made = Puzzle.createState(definition, badOptions);
    });
    assert.ok(made, 'createState gives a state');
    const state = made;
    assert.doesNotThrow(() => {
      Puzzle.createState(definition);
      Puzzle.actions(state);
      Puzzle.hashState(state);
      Puzzle.cloneState(state);
      Puzzle.tick(state, 1);
      Puzzle.reset(state);
    });
  }
});

// ---------------------------------------------------------------- createState and the state's shape (3.15)

test('createState: the state holds exactly the fields 3.15 lists', () => {
  const state = makeState(['#######', '#@BP.G#', '#######'], {
    puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'zz_t.solved' },
  });
  assert.deepEqual(Object.keys(state), [
    'width',
    'height',
    'tiles',
    'tiles0',
    'objects',
    'solidAt',
    'floorAt',
    'groups',
    'signals',
    'external',
    'beams',
    'player',
    'relics',
    'goal',
    'solved',
    'unstable',
    'time',
  ]);
  assert.ok(
    state.tiles instanceof Uint8Array &&
      state.tiles0 instanceof Uint8Array &&
      state.tiles.length === 21 &&
      state.tiles !== state.tiles0,
  );
  assert.ok(
    state.solidAt instanceof Int16Array && state.floorAt instanceof Int16Array && state.signals instanceof Uint8Array,
  );
  assert.equal(Object.getPrototypeOf(state.external), null);
  assert.deepEqual(state.groups, ['A']);
  assert.deepEqual(state.goal, ['A']);
  assert.deepEqual(state.relics, { kindle: false, windstep: false, prism: false });
  // The entry spawn (x0, y0) is kept with the player so reset can return the hero to it (section 9, item 6).
  assert.deepEqual(state.player, { x: 1, y: 1, x0: 1, y0: 1 });
  assert.equal(state.solved, false);
  assert.equal(state.unstable, false);
  assert.equal(state.time, 0);
  assert.deepEqual(state.beams, []);
  assert.equal(state.solidAt[1 * 7 + 2], recordAt(state, 2, 1, 'block').index);
  assert.equal(state.floorAt[1 * 7 + 3], recordAt(state, 3, 1, 'plate').index);
  assert.equal(state.solidAt[1 * 7 + 3], -1);
  state.objects.forEach((record, i) => assert.equal(record.index, i));
});

test('createState: every record type has exactly the fields of the 3.15 table', () => {
  const state = makeState(['################', '#@BPsfbemrugdRC#', '################'], {
    legend: {
      's': legendEntry({ type: 'switch', group: 'S', mode: 'timed', time: 4 }),
      'f': legendEntry({ type: 'brazier', group: 'F', order: 2, timed: 6 }),
      'b': legendEntry({ type: 'bramble' }),
      'e': legendEntry({ type: 'emitter', dir: 'n', group: 'E' }),
      'm': legendEntry({ type: 'mirror', orient: '\\', fixed: true }),
      'r': legendEntry({ type: 'receptor', group: 'Q' }),
      'u': legendEntry({ type: 'rune', group: 'U', lit: true }),
      'g': legendEntry({ type: 'gate', group: 'G', invert: true }),
      'd': legendEntry({ type: 'door', lock: 'group:D', latch: true }),
    },
  });
  const fields = (/** @type {string} */ type) =>
    Object.keys(state.objects.filter((record) => record.type === type)[0])
      .sort()
      .join(' ');
  const want = {
    block: 'x y x0 y0 gone',
    plate: 'x y group on',
    switch: 'x y group mode time on on0 left beamed',
    brazier: 'x y group order timed lit lit0 left',
    bramble: 'x y permanent burned burned0',
    emitter: 'x y dir group on',
    mirror: 'x y orientation orientation0 fixed',
    receptor: 'x y group on',
    rune: 'x y group lit lit0',
    gate: 'x y group invert open',
    door: 'x y lock group latch open open0',
    reset: 'x y',
    static: 'x y src solid',
  };
  for (const [type, expected] of Object.entries(want)) {
    assert.equal(fields(type), (expected + ' index key type').split(' ').sort().join(' '), type);
  }
  assert.deepEqual(Object.assign({}, ofType(state, 'switch')[0]), {
    type: 'switch',
    index: 2,
    key: 'zz_t.switch.4.1',
    x: 4,
    y: 1,
    group: 'S',
    mode: 'timed',
    time: 4,
    on: false,
    on0: false,
    left: 0,
    beamed: false,
  });
  assert.deepEqual(Object.assign({}, ofType(state, 'brazier')[0]), {
    type: 'brazier',
    index: 3,
    key: 'zz_t.brazier.5.1',
    x: 5,
    y: 1,
    group: 'F',
    order: 2,
    timed: 6,
    lit: false,
    lit0: false,
    left: 0,
  });
  assert.deepEqual(Object.assign({}, ofType(state, 'door')[0]), {
    type: 'door',
    index: 10,
    key: 'zz_t.door.12.1',
    x: 12,
    y: 1,
    lock: 'group:D',
    group: 'D',
    latch: true,
    open: false,
    open0: false,
  });
  assert.deepEqual(Object.assign({}, ofType(state, 'static')[0]), {
    type: 'static',
    index: 12,
    key: 'zz_t.chest.14.1',
    x: 14,
    y: 1,
    src: 'chest',
    solid: true,
  });
  assert.equal(ofType(state, 'mirror')[0].orientation, '\\');
  assert.equal(ofType(state, 'mirror')[0].fixed, true);
  assert.equal(ofType(state, 'rune')[0].lit, true);
  assert.equal(ofType(state, 'emitter')[0].group, 'E');
  assert.deepEqual(state.groups, ['A', 'D', 'E', 'F', 'G', 'Q', 'S', 'U']);
});

test('createState: persistence keys are <roomId>.<type>.<x>.<y>, or <roomId>.<id> with an id param (3.14)', () => {
  const state = makeState(['#####', '#@B.#', '#####'], {
    objects: [{ type: 'mirror', x: 3, y: 1, orient: '/', id: 'mirror_ne' }],
  });
  assert.equal(recordAt(state, 2, 1, 'block').key, 'zz_t.block.2.1');
  assert.equal(recordAt(state, 3, 1, 'mirror').key, 'zz_t.mirror_ne');
});

test('createState: objects outside puzzle-core make no record and are never solid (exit, hazard, moth, trigger, enemy, waves, boss)', () => {
  const state = makeState(['#######', '#@.x..#', '#######'], {
    objects: [
      { type: 'exit', x: 6, y: 1, w: 1, h: 1, to: 'zz_b', spawn: 'w' },
      { type: 'hazard', x: 2, y: 1, kind: 'spikes', period: 2, on: 1 },
      { type: 'trigger', x: 4, y: 1, w: 1, h: 1 },
      { type: 'enemy', kind: 'thornling', x: 5, y: 1 },
      { type: 'waves', trigger: [1, 1, 2, 1], waves: [[{ kind: 'thornling', x: 4, y: 1 }]] },
      { type: 'boss', kind: 'briarmother', x: 4, y: 1 },
    ],
  });
  assert.equal(state.objects.length, 0);
  for (let x = 1; x <= 5; x++) assert.equal(Puzzle.walkable(state, x, 1), true);
});

test('createState: options.spawn picks the entry, and an unknown name falls back to default', () => {
  const definition = room(['#####', '#@..#', '#####']);
  definition.spawns['e'] = [3, 1];
  assert.deepEqual(Puzzle.createState(definition, { spawn: 'e' }).player, { x: 3, y: 1, x0: 3, y0: 1 });
  assert.deepEqual(Puzzle.createState(definition, { spawn: 'nope' }).player, { x: 1, y: 1, x0: 1, y0: 1 });
  assert.deepEqual(Puzzle.createState(definition).player, { x: 1, y: 1, x0: 1, y0: 1 });
});

// ---------------------------------------------------------------- signals (DESIGN 6.3)

test('signals: a group is ON when it has at least one input and all of them are active; with no inputs it is OFF', () => {
  const state = makeState(['########', '#@P.PaG#', '########'], {
    legend: { 'a': legendEntry({ type: 'gate', group: 'Z' }) },
  });
  assert.equal(Puzzle.signal(state, 'A'), false);
  assert.equal(Puzzle.signal(state, 'Z'), false, 'a group with no inputs is OFF');
  assert.equal(Puzzle.signal(state, 'nope'), false);
  Puzzle.movePlayer(state, 2, 1);
  assert.equal(Puzzle.signal(state, 'A'), false, 'one of two plates is not enough');
  assert.deepEqual(Array.from(state.signals), [0, 0]);
});

test('signals: every input type counts: plate, receptor, switch, brazier, rune', () => {
  const state = makeState(
    ['#########', '#@P.....#', '#S.F.u..#', '#e.r....#', '#########'],
    {
      legend: {
        'u': legendEntry({ type: 'rune', group: 'A' }),
        'e': legendEntry({ type: 'emitter', dir: 'e' }),
        'r': legendEntry({ type: 'receptor', group: 'A' }),
      },
    },
    KINDLE,
  );
  // The receptor is lit by the emitter from the start. Four more inputs to go.
  assert.equal(recordAt(state, 3, 3, 'receptor').on, true);
  Puzzle.shotHit(state, 1, 2, { dir: 's' });
  Puzzle.shotHit(state, 3, 2, { dir: 's', kindle: true });
  Puzzle.movePlayer(state, 5, 1);
  Puzzle.movePlayer(state, 5, 2);
  assert.equal(Puzzle.signal(state, 'A'), false, 'the plate is still free');
  Puzzle.movePlayer(state, 4, 2);
  Puzzle.movePlayer(state, 2, 1);
  assert.equal(Puzzle.signal(state, 'A'), true);
  Puzzle.shotHit(state, 1, 2, { dir: 's' });
  assert.equal(Puzzle.signal(state, 'A'), false);
});

test('signals: an enemy or waves group is the external input enemies:<group>, off until the kernel sets it (4.1)', () => {
  const state = makeState(['######', '#@P.G#', '######'], {
    objects: [
      { type: 'enemy', kind: 'boar', x: 3, y: 1, group: 'A' },
      { type: 'waves', trigger: [1, 1, 1, 1], waves: [[]], group: 'W' },
    ],
  });
  assert.deepEqual(Object.assign({}, state.external), { 'enemies:A': false, 'enemies:W': false });
  assert.deepEqual(state.groups, ['A', 'W']);
  Puzzle.movePlayer(state, 2, 1);
  assert.equal(Puzzle.signal(state, 'A'), false, 'the plate is down but the enemies still live');
  const events = Puzzle.setExternal(state, 'enemies:A', true);
  assert.equal(Puzzle.signal(state, 'A'), true);
  assert.deepEqual(names(events), ['signal', 'gate']);
  assert.equal(Puzzle.signal(state, 'W'), false);
  Puzzle.setExternal(state, 'enemies:W', true);
  assert.equal(Puzzle.signal(state, 'W'), true, 'a group fed only by a wave turns on when the wave is done');
});

test('signals: enemies do not press plates. Only the player and blocks do', () => {
  const state = makeState(['######', '#@.P.#', '######'], { objects: [{ type: 'enemy', kind: 'boar', x: 3, y: 1 }] });
  assert.equal(recordAt(state, 3, 1, 'plate').on, false);
});

// ---------------------------------------------------------------- door (DESIGN 6.3, section 9 item 12)

test('door: a solid tile until unlocked. It stops walking, pushes, shots and beams', () => {
  const state = makeState(['########', '#eB@.D.#', '########'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'enemies' }), 'e': legendEntry({ type: 'emitter', dir: 's' }) },
  });
  assert.equal(Puzzle.walkable(state, 5, 1), false);
  assert.equal(Puzzle.shotHit(state, 5, 1, { dir: 'e', kindle: true, prism: true }).result, 'stop');
  assert.deepEqual(Puzzle.traceShot(state, 3, 1, 'e', 7).hit, {
    x: 5,
    y: 1,
    index: recordAt(state, 5, 1, 'door').index,
  });
  Puzzle.setExternal(state, 'enemies', true);
  assert.equal(recordAt(state, 5, 1, 'door').open, true);
  assert.equal(Puzzle.walkable(state, 5, 1), true);
  assert.equal(Puzzle.shotHit(state, 5, 1, { dir: 'e' }).result, 'pass');
  assert.equal(Puzzle.traceShot(state, 3, 1, 'e', 7).hit, null);
});

test("door lock 'enemies': opens when all enemies are dead and stays open for the visit", () => {
  const state = makeState(['######', '#@.D.#', '######'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'enemies' }) },
  });
  const events = Puzzle.setExternal(state, 'enemies', true);
  assert.deepEqual(
    events.map(eventFields).map((event) => [event.type, event.index, event.open]),
    [['door', 0, true]],
  );
  Puzzle.setExternal(state, 'enemies', false);
  assert.equal(recordNo(state, 0, 'door').open, true, 'it does not close again');
  assert.equal(recordNo(state, 0, 'door').open0, false, 'and it is not saved: no latch');
});

test("door lock 'group:X' without latch follows the signal like a gate", () => {
  const state = makeState(['#######', '#@P.D.#', '#######'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'group:A' }) },
  });
  assert.equal(recordAt(state, 4, 1, 'door').group, 'A');
  assert.deepEqual(names(Puzzle.movePlayer(state, 2, 1)), ['plate', 'signal', 'door']);
  assert.equal(recordAt(state, 4, 1, 'door').open, true);
  Puzzle.movePlayer(state, 3, 1);
  assert.equal(recordAt(state, 4, 1, 'door').open, false);
  assert.equal(solid(state, 4, 1), true);
});

test("door lock 'group:X' with latch opens once and stays open, through reset too (open0)", () => {
  const state = makeState(['#######', '#@P.D.#', '#######'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'group:A', latch: true }) },
  });
  Puzzle.movePlayer(state, 2, 1);
  Puzzle.movePlayer(state, 3, 1);
  const door = recordAt(state, 4, 1, 'door');
  assert.equal(door.open, true);
  assert.equal(door.open0, true);
  Puzzle.reset(state);
  assert.equal(door.open, true, '"with latch, forever" (3.15)');
  // On the next visit the kernel passes the saved flag and the door starts open.
  const again = makeState(
    ['#######', '#@P.D.#', '#######'],
    { legend: { 'D': legendEntry({ type: 'door', lock: 'group:A', latch: true }) } },
    { flags: { 'zz_t.door.4.1': true } },
  );
  assert.equal(recordAt(again, 4, 1, 'door').open, true);
  assert.equal(Puzzle.walkable(again, 4, 1), true);
});

test("door lock 'key': opened by the external key:<objectKey>, forever", () => {
  const rows = ['######', '#@.D.#', '######'],
    extra = { legend: { 'D': legendEntry({ type: 'door', lock: 'key' }) } };
  const state = makeState(rows, extra);
  Puzzle.setExternal(state, 'key:zz_t.door.9.9', true);
  assert.equal(recordNo(state, 0, 'door').open, false);
  Puzzle.setExternal(state, 'key:zz_t.door.3.1', true);
  assert.equal(recordNo(state, 0, 'door').open, true);
  assert.equal(recordNo(state, 0, 'door').open0, true);
  assert.equal(recordNo(makeState(rows, extra, { flags: { 'zz_t.door.3.1': true } }), 0, 'door').open, true);
  assert.equal(
    recordNo(
      makeState(rows, extra, {
        flags: /** @type {Record<string, boolean>} */ (/** @type {unknown} */ ({ 'zz_t.door.3.1': 1 })),
      }),
      0,
      'door',
    ).open,
    false,
    'only the value true counts',
  );
});

test("door lock 'flag:NAME': opened by the external flag:NAME", () => {
  const state = makeState(['######', '#@.D.#', '######'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'flag:kindlings.3' }) },
  });
  Puzzle.setExternal(state, 'flag:kindlings.2', true);
  assert.equal(recordNo(state, 0, 'door').open, false);
  Puzzle.setExternal(state, 'flag:kindlings.3', true);
  assert.equal(recordNo(state, 0, 'door').open, true);
  const opened = makeState(
    ['######', '#@.D.#', '######'],
    { legend: { 'D': legendEntry({ type: 'door', lock: 'flag:kindlings.3' }) } },
    { external: { 'flag:kindlings.3': true } },
  );
  assert.equal(recordNo(opened, 0, 'door').open, true, 'options.external is read at creation');
});

test("door lock 'solved': opens when the room puzzle is solved", () => {
  const state = makeState(['#######', '#@P.D.#', '#######'], {
    legend: { 'D': legendEntry({ type: 'door', lock: 'solved', latch: true }) },
    puzzle: goalOnly('group:A'),
  });
  assert.equal(recordAt(state, 4, 1, 'door').open, false);
  const events = Puzzle.movePlayer(state, 2, 1);
  assert.deepEqual(names(events), ['plate', 'signal', 'solved', 'door']);
  assert.equal(recordAt(state, 4, 1, 'door').open, true);
  assert.equal(recordAt(state, 4, 1, 'door').open0, true);
});

// ---------------------------------------------------------------- gate

test('gate: solid while its signal is OFF, open while ON; invert swaps the two', () => {
  const state = makeState(['########', '#@P.Gg.#', '########'], {
    legend: { 'g': legendEntry({ type: 'gate', group: 'A', invert: true }) },
  });
  const gate = recordAt(state, 4, 1, 'gate'),
    inverted = recordAt(state, 5, 1, 'gate');
  assert.equal(gate.open, false);
  assert.equal(solid(state, 4, 1), true);
  assert.equal(Puzzle.walkable(state, 4, 1), false);
  assert.equal(inverted.open, true);
  assert.equal(solid(state, 5, 1), false);
  assert.equal(Puzzle.walkable(state, 5, 1), true);
  const events = Puzzle.movePlayer(state, 2, 1);
  assert.deepEqual(
    events.filter((event) => event.type === 'gate').map((event) => [event.index, event.open]),
    [
      [gate.index, true],
      [inverted.index, false],
    ],
  );
  assert.equal(gate.open, true);
  assert.equal(inverted.open, false);
  assert.equal(solid(state, 5, 1), true);
  Puzzle.movePlayer(state, 3, 1);
  assert.equal(gate.open, false);
  assert.equal(inverted.open, true);
});

test('gate: never closes on top of the player. It waits and closes when the tile is free', () => {
  const state = makeState(['#######', '#@.G.S#', '#######']);
  Puzzle.shotHit(state, 5, 1, { dir: 'e' });
  assert.equal(recordAt(state, 3, 1, 'gate').open, true);
  Puzzle.movePlayer(state, 2, 1);
  Puzzle.movePlayer(state, 3, 1);
  const events = Puzzle.shotHit(state, 5, 1, { dir: 'e' }).events;
  assert.equal(Puzzle.signal(state, 'A'), false);
  assert.equal(recordAt(state, 3, 1, 'gate').open, true, 'the hero is standing in it');
  assert.equal(find(events, 'gate'), undefined);
  const out = Puzzle.movePlayer(state, 4, 1);
  assert.deepEqual(
    out.map(eventFields).map((event) => [event.type, event.open]),
    [['gate', false]],
  );
  assert.equal(solid(state, 3, 1), true);
});

test('gate: never closes on a block. It waits and closes when the block has moved on', () => {
  const state = makeState(['########', '#@B.G..#', '#S######', '########'], {});
  Puzzle.shotHit(state, 1, 2, { dir: 's' });
  Puzzle.tryPush(state, 2, 1, 'e');
  Puzzle.movePlayer(state, 2, 1);
  Puzzle.tryPush(state, 3, 1, 'e');
  Puzzle.movePlayer(state, 3, 1);
  const block = ofType(state, 'block')[0],
    gate = ofType(state, 'gate')[0];
  assert.deepEqual([block.x, block.y], [4, 1]);
  Puzzle.shotHit(state, 1, 2, { dir: 's' });
  assert.equal(Puzzle.signal(state, 'A'), false);
  assert.equal(gate.open, true, 'a block is standing in it');
  assert.equal(state.solidAt[1 * 8 + 4], block.index);
  const events = Puzzle.tryPush(state, 4, 1, 'e');
  assert.deepEqual(names(events), ['block_move', 'gate']);
  assert.equal(gate.open, false);
  assert.equal(state.solidAt[1 * 8 + 4], gate.index);
  assert.equal(state.solidAt[1 * 8 + 5], block.index);
});

test('gate: one the hero spawns inside starts open and waits', () => {
  const definition = room(['#####', '#.G.#', '#####']);
  definition.spawns.default = [2, 1];
  const state = Puzzle.createState(definition);
  assert.equal(recordNo(state, 0, 'gate').open, true);
  Puzzle.movePlayer(state, 3, 1);
  assert.equal(recordNo(state, 0, 'gate').open, false);
});

// ---------------------------------------------------------------- block

test('block: moves exactly one tile in the pushed direction onto floor, floor2, bridge, a plate or a rune', () => {
  for (const [symbol, legend] of /** @type {[string, Record<string, ReturnType<typeof legendEntry>>][]} */ ([
    ['.', {}],
    [',', {}],
    ['=', {}],
    ['P', {}],
    ['u', { 'u': legendEntry({ type: 'rune', group: 'A' }) }],
  ])) {
    const state = makeState(['#######', '#@B' + symbol + '..#', '#######'], { legend });
    assert.equal(Puzzle.canPush(state, 2, 1, 'e'), true, symbol);
    const events = Puzzle.tryPush(state, 2, 1, 'e');
    assert.deepEqual(
      Object.assign({}, events[0]),
      { type: 'block_move', index: 0, fromX: 2, fromY: 1, x: 3, y: 1, distance: 1, slide: false, delay: 0 },
      symbol,
    );
    const block = ofType(state, 'block')[0];
    assert.deepEqual([block.x, block.y, block.gone], [3, 1, false], symbol);
    assert.equal(solid(state, 2, 1), false);
    assert.equal(state.solidAt[1 * 7 + 3], block.index);
  }
});

test('block: all four directions work, and a push of a tile with no block does nothing', () => {
  const rows = ['#####', '#...#', '#.B.#', '#...#', '#####'];
  for (const [dir, x, y] of /** @type {[string, number, number][]} */ ([
    ['n', 2, 1],
    ['e', 3, 2],
    ['s', 2, 3],
    ['w', 1, 2],
  ])) {
    const state = makeState(rows);
    Puzzle.tryPush(state, 2, 2, dir);
    assert.deepEqual([state.objects[0].x, state.objects[0].y], [x, y], dir);
  }
  const state = makeState(rows);
  assert.deepEqual(Puzzle.tryPush(state, 1, 1, 'e'), []);
  assert.deepEqual(Puzzle.tryPush(state, 2, 2, 'x'), []);
  assert.deepEqual(Puzzle.tryPush(state, 99, 2, 'e'), []);
  assert.equal(Puzzle.canPush(state, 1, 1, 'e'), false);
});

test('block: cannot enter a wall, a pillar, the void, or a tile with any solid object', () => {
  /** @type {Record<string, ObjectSpec | null>} */
  const solids = {
    'B': null,
    'G': null,
    '%': null,
    'F': null,
    'M': null,
    'C': null,
    'S': null,
    't': null,
    'Y': null,
    'p': null,
    'n': null,
    'D': { type: 'door', lock: 'key' },
    'N': { type: 'npc', id: 'maren' },
    'E': { type: 'emitter', dir: 'n' },
    'r': { type: 'receptor', group: 'A' },
    'a': { type: 'tablet', codex: 'tab_tw_1' },
    'g': { type: 'sign', text: 'x' },
  };
  for (const symbol of ['#', 'T', ' ', ...Object.keys(solids)]) {
    const legend = solids[symbol] ? { [symbol]: legendEntry(solids[symbol]) } : {};
    const state = makeState(['#######', '#@B' + symbol + '..#', '#######'], { legend });
    assert.equal(Puzzle.canPush(state, 2, 1, 'e'), false, "into '" + symbol + "'");
    assert.deepEqual(Puzzle.tryPush(state, 2, 1, 'e'), [], "into '" + symbol + "'");
    assert.deepEqual([state.objects[0].x, state.objects[0].y], [2, 1]);
  }
});

test('block: cannot enter a tile with an enemy (the occupied test), the hero, or the reset rune (3.15)', () => {
  const state = makeState(['#######', '#@B...#', '#######']);
  /** @type {number[][]} */
  const seen = [];
  assert.equal(
    Puzzle.canPush(state, 2, 1, 'e', (x, y) => {
      seen.push([x, y]);
      return true;
    }),
    false,
  );
  assert.deepEqual(seen, [[3, 1]]);
  assert.deepEqual(
    Puzzle.tryPush(state, 2, 1, 'e', () => true),
    [],
  );
  assert.equal(
    Puzzle.canPush(state, 2, 1, 'e', () => false),
    true,
  );
  assert.equal(Puzzle.canPush(state, 2, 1, 'w'), false, 'never onto the hero');
  const resetRuneState = makeState(['#######', '#@BR..#', '#######']);
  assert.equal(Puzzle.canPush(resetRuneState, 2, 1, 'e'), false, 'a block may not enter the reset rune');
  assert.equal(Puzzle.walkable(resetRuneState, 3, 1), true, 'the hero may');
});

test('block: may enter an open gate or door and a burned bramble', () => {
  const state = makeState(['########', '#@BG.%.#', '#S######', '########'], {}, KINDLE);
  Puzzle.shotHit(state, 1, 2, { dir: 's' });
  assert.equal(Puzzle.tryPush(state, 2, 1, 'e').length > 0, true);
  Puzzle.tryPush(state, 3, 1, 'e');
  assert.equal(Puzzle.canPush(state, 4, 1, 'e'), false, 'the bramble is in the way');
  Puzzle.shotHit(state, 5, 1, { dir: 'e', kindle: true });
  assert.equal(Puzzle.canPush(state, 4, 1, 'e'), true);
});

test('block: pushed into water or lava it sinks and the tile becomes bridge', () => {
  for (const [symbol, into] of [
    ['~', 'water'],
    ['L', 'lava'],
  ]) {
    const state = makeState(['######', '#@B' + symbol + '.#', '######']);
    assert.equal(Puzzle.walkable(state, 3, 1), false);
    const events = Puzzle.tryPush(state, 2, 1, 'e');
    assert.deepEqual(names(events), ['block_move', 'block_sink', 'tile']);
    assert.deepEqual(Object.assign({}, events[1]), { type: 'block_sink', index: 0, x: 3, y: 1, into, delay: 0.25 });
    assert.deepEqual(Object.assign({}, events[2]), { type: 'tile', x: 3, y: 1, tile: Puzzle.Tile.BRIDGE, delay: 0.25 });
    assert.equal(tileAt(state, 3, 1), Puzzle.Tile.BRIDGE);
    assert.equal(recordNo(state, 0, 'block').gone, true);
    assert.equal(solid(state, 3, 1), false);
    assert.equal(Puzzle.walkable(state, 3, 1), true, 'the hero can cross');
    assert.equal(
      state.tiles0[1 * 6 + 3],
      Puzzle.TILE_CHARS[/** @type {keyof typeof Puzzle.TILE_CHARS} */ (symbol)],
      'tiles0 keeps the original',
    );
  }
});

test('block: a second block crosses the bridge a sunk block made', () => {
  const state = makeState(['########', '#@BB~.P#', '########']);
  assert.equal(Puzzle.canPush(state, 2, 1, 'e'), false, 'two blocks in a row do not move');
  Puzzle.tryPush(state, 3, 1, 'e'); // the far block sinks at 4,1
  assert.equal(tileAt(state, 4, 1), Puzzle.Tile.BRIDGE);
  for (const x of [2, 3, 4, 5]) assert.equal(Puzzle.tryPush(state, x, 1, 'e').length > 0, true, 'push from ' + x);
  assert.equal(recordAt(state, 6, 1, 'plate').on, true);
  assert.equal(Puzzle.signal(state, 'A'), true);
});

test('block: pushed into a pit it falls and the tile becomes floor', () => {
  const state = makeState(['######', '#@Bo.#', '######']);
  const events = Puzzle.tryPush(state, 2, 1, 'e');
  assert.deepEqual(names(events), ['block_move', 'block_fall', 'tile']);
  assert.deepEqual(Object.assign({}, events[1]), { type: 'block_fall', index: 0, x: 3, y: 1, delay: 0.25 });
  assert.equal(tileAt(state, 3, 1), Puzzle.Tile.FLOOR);
  assert.equal(recordNo(state, 0, 'block').gone, true);
  assert.equal(Puzzle.walkable(state, 3, 1), true);
});

test('block: on ice it keeps sliding until the next tile is not valid', () => {
  const state = makeState(['#########', '#@Biiii.#', '#########']);
  const events = Puzzle.tryPush(state, 2, 1, 'e');
  // Slides over four ice tiles and steps onto the floor after them, where it stops (floor is not ice).
  assert.deepEqual(Object.assign({}, events[0]), {
    type: 'block_move',
    index: 0,
    fromX: 2,
    fromY: 1,
    x: 7,
    y: 1,
    distance: 5,
    slide: true,
    delay: 0,
  });
  const wall = makeState(['########', '#@Biiii#', '########']);
  Puzzle.tryPush(wall, 2, 1, 'e');
  assert.deepEqual([wall.objects[0].x, wall.objects[0].y], [6, 1], 'stops on the last ice tile before the wall');
  const stop = makeState(['#########', '#@BiiCi.#', '#########'], {
    legend: { 'C': legendEntry({ type: 'block' }, 'ice') },
  });
  Puzzle.tryPush(stop, 2, 1, 'e');
  assert.deepEqual([stop.objects[0].x, stop.objects[0].y], [4, 1], 'stops before another block');
});

test('block: sliding on ice into water, lava or a pit, it sinks or falls there', () => {
  const state = makeState(['########', '#@Bii~.#', '########']);
  const events = Puzzle.tryPush(state, 2, 1, 'e');
  assert.deepEqual(names(events), ['block_move', 'block_sink', 'tile']);
  assert.equal(find(events, 'block_move')?.distance, 3);
  assert.equal(tileAt(state, 5, 1), Puzzle.Tile.BRIDGE);
  const pitState = makeState(['########', '#@Biio.#', '########']);
  assert.deepEqual(names(Puzzle.tryPush(pitState, 2, 1, 'e')), ['block_move', 'block_fall', 'tile']);
  assert.equal(tileAt(pitState, 5, 1), Puzzle.Tile.FLOOR);
});

test('block: cannot be pulled. Walking away from a block leaves it where it is', () => {
  const state = makeState(['######', '#.@B.#', '######']);
  Puzzle.apply(state, { type: 'step', dir: 'w' });
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [3, 1]);
  assert.deepEqual([state.player.x, state.player.y], [1, 1]);
});

test('block: stops shots and beams', () => {
  const state = makeState(['########', '#e.B..r#', '#@.....#', '########'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(recordAt(state, 6, 1, 'receptor').on, false);
  assert.deepEqual(state.beams, [{ emitter: 0, x0: 1, y0: 1, x1: 3, y1: 1 }]);
  assert.equal(Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true, prism: true }).result, 'stop');
  assert.deepEqual(Puzzle.traceShot(state, 3, 2, 'n', 7), { path: [3, 1], hit: { x: 3, y: 1, index: 1 } });
  Puzzle.tryPush(state, 3, 1, 's');
  assert.equal(recordAt(state, 6, 1, 'receptor').on, true);
});

// ---------------------------------------------------------------- plate

test('plate: active while the player or a block is on its tile', () => {
  const state = makeState(['#######', '#@BP..#', '#######']);
  const plate = recordAt(state, 3, 1, 'plate');
  assert.equal(plate.on, false);
  assert.deepEqual(names(Puzzle.tryPush(state, 2, 1, 'e')), ['block_move', 'plate', 'signal']);
  assert.equal(plate.on, true);
  Puzzle.tryPush(state, 3, 1, 'e');
  assert.equal(plate.on, false);
  assert.deepEqual(
    Puzzle.movePlayer(state, 3, 1)
      .map(eventFields)
      .map((event) => [event.type, event.on]),
    [
      ['plate', true],
      ['signal', true],
    ],
  );
  assert.deepEqual(
    Puzzle.movePlayer(state, 2, 1)
      .map(eventFields)
      .map((event) => [event.type, event.on]),
    [
      ['plate', false],
      ['signal', false],
    ],
  );
  assert.equal(Puzzle.walkable(state, 3, 1), true, 'a plate is not solid');
});

// ---------------------------------------------------------------- switch

test('switch (toggle): a player shot flips it. Solid. Stops shots', () => {
  const state = makeState(['#######', '#@.S.G#', '#######']);
  const switchObject = recordAt(state, 3, 1, 'switch');
  assert.equal(Puzzle.walkable(state, 3, 1), false);
  const hit = Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  assert.equal(hit.result, 'stop');
  assert.deepEqual(
    hit.events.map(eventFields).map((event) => [event.type, event.on === undefined ? event.open : event.on]),
    [
      ['switch', true],
      ['signal', true],
      ['gate', true],
    ],
  );
  assert.equal(switchObject.on, true);
  Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  assert.equal(switchObject.on, false);
  assert.equal(recordAt(state, 5, 1, 'gate').open, false);
  assert.equal(Puzzle.traceShot(state, 1, 1, 'e', 7).hit?.index, switchObject.index);
});

test('switch (timed): a shot turns it on for `time` seconds, then it goes off', () => {
  const state = makeState(['#######', '#@.s.G#', '#######'], {
    legend: { s: legendEntry({ type: 'switch', group: 'A', mode: 'timed', time: 2 }) },
  });
  const switchObject = recordAt(state, 3, 1, 'switch');
  Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  assert.equal(switchObject.on, true);
  assert.equal(switchObject.left, 2);
  assert.equal(recordAt(state, 5, 1, 'gate').open, true);
  assert.deepEqual(Puzzle.tick(state, 0.5), []);
  assert.equal(switchObject.left, 1.5);
  assert.deepEqual(
    Puzzle.tick(state, 0.5)
      .map(eventFields)
      .map((event) => [event.type, event.index, event.left]),
    [['timer', switchObject.index, 1]],
  );
  assert.deepEqual(Puzzle.tick(state, 0.5), []);
  assert.equal(switchObject.on, true);
  assert.deepEqual(names(Puzzle.tick(state, 0.5)), ['switch', 'signal', 'gate']);
  assert.equal(switchObject.on, false);
  assert.equal(switchObject.left, 0);
  assert.equal(recordAt(state, 5, 1, 'gate').open, false);
});

test('switch (timed): a second shot starts the time over, and 60 small ticks equal one second', () => {
  const state = makeState(['#######', '#@.s.G#', '#######'], {
    legend: { s: legendEntry({ type: 'switch', group: 'A', mode: 'timed', time: 2 }) },
  });
  const switchObject = recordAt(state, 3, 1, 'switch');
  Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  for (let i = 0; i < 60; i++) Puzzle.tick(state, 1 / 60);
  assert.ok(Math.abs(switchObject.left - 1) < 1e-6);
  Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  assert.equal(switchObject.left, 2);
  for (let i = 0; i < 119; i++) Puzzle.tick(state, 1 / 60);
  assert.equal(switchObject.on, true);
  Puzzle.tick(state, 1 / 60);
  Puzzle.tick(state, 1 / 60);
  assert.equal(switchObject.on, false);
});

test('switch (toggle) and beams: a beam flips it once when it starts hitting it, not while it stays (section 9, item 13)', () => {
  const state = makeState(['########', '#e.B..S#', '#@.....#', '########'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) },
  });
  const switchObject = recordAt(state, 6, 1, 'switch');
  assert.equal(switchObject.on, false);
  assert.equal(switchObject.beamed, false, 'the block is in the way');
  const events = Puzzle.tryPush(state, 3, 1, 's');
  assert.deepEqual(names(events), ['block_move', 'beams', 'switch', 'signal']);
  assert.equal(switchObject.on, true);
  assert.equal(switchObject.beamed, true);
  Puzzle.tick(state, 5);
  Puzzle.movePlayer(state, 2, 2);
  Puzzle.tick(state, 5);
  assert.equal(switchObject.on, true, 'it does not flip again while the beam stays');
  Puzzle.shotHit(state, 6, 1, { dir: 'e' });
  assert.equal(switchObject.on, false, 'a shot still flips it');
  assert.equal(switchObject.beamed, true);
});

test('switch (toggle) and beams: each new arrival of the beam flips it again; leaving does not', () => {
  const state = makeState(['########', '#e.M...#', '#..S...#', '#@.....#', '########'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'M': legendEntry({ type: 'mirror', orient: '/' }) },
  });
  const switchObject = recordAt(state, 3, 2, 'switch');
  // '/' sends the east-going beam north, into the wall. Flipped to '\' it goes south, onto the switch.
  assert.equal(switchObject.on, false);
  Puzzle.flipMirror(state, 3, 1);
  assert.equal(switchObject.on, true);
  assert.equal(switchObject.beamed, true);
  Puzzle.flipMirror(state, 3, 1);
  assert.equal(switchObject.on, true, 'the beam leaving does not flip it');
  assert.equal(switchObject.beamed, false);
  Puzzle.flipMirror(state, 3, 1);
  assert.equal(switchObject.on, false, 'the second arrival flips it back');
});

test('switch (toggle) and beams: a beam already on it when the room is entered does not flip it', () => {
  const state = makeState(['######', '#e..S#', '#@...#', '######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) },
  });
  assert.equal(recordAt(state, 4, 1, 'switch').on, false);
  assert.equal(recordAt(state, 4, 1, 'switch').beamed, true);
});

test('switch (timed) and beams: held on while the beam hits it, and for `time` seconds after', () => {
  const state = makeState(['########', '#e.M...#', '#..s.G.#', '#@.....#', '########'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      's': legendEntry({ type: 'switch', group: 'A', mode: 'timed', time: 3 }),
    },
  });
  const switchObject = recordAt(state, 3, 2, 'switch');
  Puzzle.flipMirror(state, 3, 1);
  assert.equal(switchObject.on, true);
  Puzzle.tick(state, 30);
  assert.equal(switchObject.on, true, 'held for as long as the beam stays');
  assert.equal(switchObject.left, 3);
  Puzzle.flipMirror(state, 3, 1);
  assert.equal(switchObject.on, true);
  Puzzle.tick(state, 2.5);
  assert.equal(switchObject.on, true);
  Puzzle.tick(state, 0.5);
  assert.equal(switchObject.on, false);
});

// ---------------------------------------------------------------- brazier

test('brazier: lit by a player shot only with Kindle. Solid. Stops shots', () => {
  const state = makeState(['#######', '#@.F.G#', '#######']);
  const fire = recordAt(state, 3, 1, 'brazier');
  assert.equal(Puzzle.walkable(state, 3, 1), false);
  let hit = Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: false });
  assert.equal(hit.result, 'stop');
  assert.deepEqual(hit.events, []);
  assert.equal(fire.lit, false);
  hit = Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true });
  assert.equal(hit.result, 'stop');
  assert.deepEqual(
    hit.events.map((event) => event.type),
    ['brazier', 'signal', 'gate'],
  );
  assert.equal(fire.lit, true);
  assert.equal(
    Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true }).result,
    'stop',
    'a lit brazier still stops a shot',
  );
  assert.equal(Puzzle.traceShot(state, 1, 1, 'e', 7).hit?.index, fire.index);
});

test('brazier: the signal turns on when all braziers of the group are lit', () => {
  const state = makeState(['########', '#@F.F.G#', '########'], {}, KINDLE);
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  assert.equal(Puzzle.signal(state, 'A'), false);
  Puzzle.shotHit(state, 4, 1, { dir: 'w', kindle: true });
  assert.equal(Puzzle.signal(state, 'A'), true);
});

test('brazier (order): lit in ascending order the group turns on', () => {
  const legend = {
    1: legendEntry({ type: 'brazier', group: 'A', order: 1 }),
    2: legendEntry({ type: 'brazier', group: 'A', order: 2 }),
    3: legendEntry({ type: 'brazier', group: 'A', order: 3 }),
  };
  const state = makeState(['########', '#@3.1.2#', '########'], { legend });
  const hit = (/** @type {number} */ x) => Puzzle.shotHit(state, x, 1, { dir: 'e', kindle: true }).events;
  assert.deepEqual(names(hit(4)), ['brazier']);
  assert.deepEqual(names(hit(6)), ['brazier']);
  assert.deepEqual(names(hit(2)), ['brazier', 'signal']);
  assert.equal(Puzzle.signal(state, 'A'), true);
});

test('brazier (order): a wrong one puts the whole group out', () => {
  const legend = {
    1: legendEntry({ type: 'brazier', group: 'A', order: 1 }),
    2: legendEntry({ type: 'brazier', group: 'A', order: 2 }),
    3: legendEntry({ type: 'brazier', group: 'A', order: 3 }),
    'z': legendEntry({ type: 'brazier', group: 'Z' }),
  };
  const state = makeState(['#########', '#@3.1.2z#', '#########'], { legend });
  const hit = (/** @type {number} */ x) => Puzzle.shotHit(state, x, 1, { dir: 'e', kindle: true }).events;
  hit(7);
  hit(4);
  const events = hit(2);
  assert.deepEqual(
    events
      .map(eventFields)
      .map((event) => [event.type, event.group === undefined ? event.index : event.group, event.lit]),
    [
      ['brazier_wrong', 'A', undefined],
      ['brazier', recordAt(state, 4, 1, 'brazier').index, false],
    ],
  );
  assert.deepEqual(
    ofType(state, 'brazier').map((brazier) => brazier.lit),
    [false, false, false, true],
    'the other group is untouched',
  );
  // First of all out of order: nothing was lit, the event still tells the view.
  assert.deepEqual(names(hit(6)), ['brazier_wrong']);
  // A lit one hit again is not wrong.
  hit(4);
  assert.deepEqual(hit(4), []);
  assert.equal(recordAt(state, 4, 1, 'brazier').lit, true);
});

test('brazier (timed): each goes out after that long', () => {
  const state = makeState(['########', '#@f.f.G#', '########'], {
    legend: { 'f': legendEntry({ type: 'brazier', group: 'A', timed: 3 }) },
  });
  const [first, second] = ofType(state, 'brazier');
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  assert.equal(first.left, 3);
  assert.deepEqual(
    Puzzle.tick(state, 1)
      .map(eventFields)
      .map((event) => [event.type, event.index, event.left]),
    [['timer', first.index, 2]],
  );
  Puzzle.tick(state, 1.5);
  assert.equal(first.lit, true);
  assert.deepEqual(
    Puzzle.tick(state, 0.5)
      .map(eventFields)
      .map((event) => [event.type, event.index, event.lit]),
    [['brazier', first.index, false]],
  );
  assert.equal(first.lit, false);
  assert.equal(first.left, 0);
  assert.equal(second.lit, false);
});

test('brazier (timed): they stop counting down while every brazier of the group is lit (section 9, item 14)', () => {
  const state = makeState(['########', '#@f.f.G#', '########'], {
    legend: { 'f': legendEntry({ type: 'brazier', group: 'A', timed: 3 }) },
  });
  const [first, second] = ofType(state, 'brazier');
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  Puzzle.tick(state, 2);
  Puzzle.shotHit(state, 4, 1, { dir: 'e', kindle: true });
  assert.equal(Puzzle.signal(state, 'A'), true);
  Puzzle.tick(state, 60);
  assert.equal(first.lit && second.lit, true);
  assert.equal(first.left, 1);
  assert.equal(second.left, 3);
  assert.equal(recordAt(state, 6, 1, 'gate').open, true);
});

test('brazier (timed): too slow and the first is out before the second is lit; a second shot on a lit one starts its time over', () => {
  const state = makeState(['########', '#@f.f.G#', '########'], {
    legend: { 'f': legendEntry({ type: 'brazier', group: 'A', timed: 3 }) },
  });
  const [first] = ofType(state, 'brazier');
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  Puzzle.tick(state, 2);
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  assert.equal(first.left, 3);
  Puzzle.tick(state, 3);
  assert.equal(first.lit, false);
  Puzzle.shotHit(state, 4, 1, { dir: 'e', kindle: true });
  assert.equal(Puzzle.signal(state, 'A'), false);
});

// ---------------------------------------------------------------- bramble

test('bramble: solid. A shot with Kindle burns it away. Without Kindle it only stops the shot', () => {
  const state = makeState(['######', '#@.%.#', '######']);
  const bramble = recordAt(state, 3, 1, 'bramble');
  assert.equal(Puzzle.walkable(state, 3, 1), false);
  let hit = Puzzle.shotHit(state, 3, 1, { dir: 'e' });
  assert.equal(hit.result, 'stop');
  assert.deepEqual(hit.events, []);
  assert.equal(bramble.burned, false);
  hit = Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true });
  assert.equal(hit.result, 'stop', 'the shot that burns it is used up');
  assert.deepEqual(
    hit.events.map(eventFields).map((event) => [event.type, event.index]),
    [['bramble', bramble.index]],
  );
  assert.equal(bramble.burned, true);
  assert.equal(Puzzle.walkable(state, 3, 1), true);
  assert.equal(Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true }).result, 'pass');
});

test('bramble: regrows on the next visit and on reset, unless permanent (then a saved flag keeps it burned)', () => {
  const rows = ['#######', '#@.%b.#', '#######'],
    extra = { legend: { 'b': legendEntry({ type: 'bramble', permanent: true }) } };
  const state = makeState(rows, extra);
  Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true });
  Puzzle.shotHit(state, 4, 1, { dir: 'e', kindle: true });
  assert.deepEqual(
    ofType(state, 'bramble').map((bramble) => [bramble.burned, bramble.burned0]),
    [
      [true, false],
      [true, true],
    ],
  );
  Puzzle.reset(state);
  assert.deepEqual(
    ofType(state, 'bramble').map((bramble) => bramble.burned),
    [false, true],
  );
  const again = makeState(rows, extra, { flags: { 'zz_t.bramble.3.1': true, 'zz_t.bramble.4.1': true } });
  assert.deepEqual(
    ofType(again, 'bramble').map((bramble) => bramble.burned),
    [false, true],
    'the flag only counts for the permanent one',
  );
  assert.equal(Puzzle.walkable(again, 4, 1), true);
});

test('bramble: stops a beam, and burning it opens the beam path (section 9, item 9)', () => {
  const state = makeState(['#######', '#e.%.r#', '#@....#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(recordAt(state, 5, 1, 'receptor').on, false);
  const events = Puzzle.shotHit(state, 3, 1, { dir: 'n', kindle: true }).events;
  assert.deepEqual(names(events), ['bramble', 'beams', 'receptor', 'signal']);
  assert.equal(recordAt(state, 5, 1, 'receptor').on, true);
});

// ---------------------------------------------------------------- emitter and the beam rules

test('emitter: on when it has no group or its group is ON. Solid', () => {
  const state = makeState(['#######', '#e...r#', '#a...q#', '#@P...#', '#######'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'a': legendEntry({ type: 'emitter', dir: 'e', group: 'A' }),
      'r': legendEntry({ type: 'receptor', group: 'R' }),
      'q': legendEntry({ type: 'receptor', group: 'Q' }),
    },
  });
  const [emitter, other] = ofType(state, 'emitter');
  assert.equal(emitter.on, true);
  assert.equal(other.on, false);
  assert.equal(Puzzle.walkable(state, 1, 1), false);
  assert.equal(Puzzle.shotHit(state, 1, 1, { dir: 'w' }).result, 'stop');
  assert.deepEqual(state.beams, [{ emitter: emitter.index, x0: 1, y0: 1, x1: 5, y1: 1 }]);
  assert.equal(Puzzle.signal(state, 'R'), true);
  assert.equal(Puzzle.signal(state, 'Q'), false);
  const events = Puzzle.movePlayer(state, 2, 3);
  assert.deepEqual(names(events), ['plate', 'signal', 'emitter', 'beams', 'receptor', 'signal']);
  assert.equal(other.on, true);
  assert.equal(Puzzle.signal(state, 'Q'), true);
  assert.deepEqual(state.beams, [
    { emitter: emitter.index, x0: 1, y0: 1, x1: 5, y1: 1 },
    { emitter: other.index, x0: 1, y0: 2, x1: 5, y1: 2 },
  ]);
  Puzzle.movePlayer(state, 3, 3);
  assert.equal(other.on, false);
  assert.equal(Puzzle.signal(state, 'Q'), false);
  assert.equal(state.beams.length, 1);
});

test('beam: goes tile by tile in each of the four directions and passes floor, floor2, pit, water, lava, ice and bridge', () => {
  const state = makeState(['#########', '#e,o~Li=#', '#@......#', '#########'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) },
  });
  assert.deepEqual(Puzzle.traceBeam(state, 0), { path: [2, 1, 3, 1, 4, 1, 5, 1, 6, 1, 7, 1], hit: null });
  assert.deepEqual(state.beams, [{ emitter: 0, x0: 1, y0: 1, x1: 7, y1: 1 }]);
  for (const [dir, end] of /** @type {[string, number[]][]} */ ([
    ['n', [3, 1]],
    ['e', [5, 3]],
    ['s', [3, 5]],
    ['w', [1, 3]],
  ])) {
    const openRoom = makeState(['#######', '#.....#', '#.....#', '#..e..#', '#.....#', '#.....#', '#######'], {
      legend: { 'e': legendEntry({ type: 'emitter', dir }) },
    });
    assert.deepEqual(openRoom.beams, [{ emitter: 0, x0: 3, y0: 3, x1: end[0], y1: end[1] }], dir);
  }
});

test('beam: stops at walls, pillars, the void and the edge of the room', () => {
  for (const symbol of ['#', 'T', ' ']) {
    const state = makeState(['#######', '#e..' + symbol + '.#', '#@....#', '#######'], {
      legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) },
    });
    assert.deepEqual(Puzzle.traceBeam(state, 0), { path: [2, 1, 3, 1], hit: null }, "'" + symbol + "'");
  }
  const edge = makeState(['.....', '.e...', '@....'], { legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) } });
  assert.deepEqual(Puzzle.traceBeam(edge, 0), { path: [2, 1, 3, 1, 4, 1], hit: null });
});

test('beam: stops at blocks, closed gates and doors, braziers, chests, npcs, other emitters, and every other solid (section 9, item 9)', () => {
  /** @type {Record<string, ObjectSpec | null>} */
  const stoppers = {
    'B': null,
    'G': null,
    'F': null,
    'C': null,
    '%': null,
    't': null,
    'Y': null,
    'p': null,
    'n': null,
    'D': { type: 'door', lock: 'key' },
    'N': { type: 'npc', id: 'maren' },
    'E': { type: 'emitter', dir: 'n', group: 'Z' },
    'a': { type: 'tablet', codex: 'tab_tw_1' },
    'g': { type: 'sign', text: 'x' },
  };
  for (const symbol of Object.keys(stoppers)) {
    /** @type {Record<string, LegendEntry>} */
    const legend = {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'r': legendEntry({ type: 'receptor', group: 'R' }),
    };
    if (stoppers[symbol]) legend[symbol] = legendEntry(stoppers[symbol]);
    const state = makeState(['########', '#e.' + symbol + '..r#', '#@.....#', '########'], { legend });
    const stop = state.objects.find((record) => record.x === 3 && record.y === 1);
    assert.ok(stop, "'" + symbol + "'");
    assert.deepEqual(
      Puzzle.traceBeam(state, 0),
      { path: [2, 1, 3, 1], hit: { x: 3, y: 1, index: stop.index } },
      "'" + symbol + "'",
    );
    assert.equal(recordAt(state, 6, 1, 'receptor').on, false, "'" + symbol + "'");
    assert.deepEqual(state.beams[0], { emitter: 0, x0: 1, y0: 1, x1: 3, y1: 1 });
  }
});

test('beam: passes plates, runes, the reset rune, open gates and doors, burned brambles and the hero', () => {
  const state = makeState(
    ['##########', '#e@PuRgd.r#', '##########'].map((row, i) => (i === 1 ? row : row + '#')),
    {
      legend: {
        'e': legendEntry({ type: 'emitter', dir: 'e' }),
        'u': legendEntry({ type: 'rune', group: 'U' }),
        'g': legendEntry({ type: 'gate', group: 'Z', invert: true }),
        'd': legendEntry({ type: 'door', lock: 'enemies' }),
        'r': legendEntry({ type: 'receptor', group: 'R' }),
      },
    },
    { external: { enemies: true } },
  );
  assert.equal(recordAt(state, 9, 1, 'receptor').on, true);
  assert.equal(Puzzle.traceBeam(state, 0).hit?.index, recordAt(state, 9, 1, 'receptor').index);
});

test('beam: at a receptor or a switch it stops and activates it', () => {
  const state = makeState(['########', '#e..r.r#', '#a..S.r#', '#@.....#', '########'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'a': legendEntry({ type: 'emitter', dir: 'e', group: 'P' }),
      'r': legendEntry({ type: 'receptor', group: 'R' }),
    },
    objects: [{ type: 'plate', x: 2, y: 3, group: 'P' }],
  });
  const records = ofType(state, 'receptor');
  assert.deepEqual(
    records.map((record) => record.on),
    [true, false, false],
    'the first receptor absorbs the beam',
  );
  Puzzle.movePlayer(state, 2, 3);
  assert.equal(recordAt(state, 4, 2, 'switch').on, true, 'the switch is activated');
  assert.equal(recordAt(state, 6, 2, 'receptor').on, false, 'and absorbs the beam');
});

test('beam: maximum length is 60 tiles, and a loop of mirrors just ends', () => {
  // Light runs the same road both ways, so the only closed loop a beam can be in is one its own
  // emitter stands in. It comes round and stops on the emitter.
  const state = makeState(['#########', '#M.....W#', '#.......#', '#e......#', '#.......#', '#W.....M#', '#########'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'n' }) },
  });
  const emitter = ofType(state, 'emitter')[0];
  const trace = Puzzle.traceBeam(state, emitter.index);
  assert.deepEqual(trace.hit, { x: 1, y: 3, index: emitter.index });
  assert.equal(trace.path.length / 2, 20);
  assert.equal(state.beams.length, 5, 'five straight segments');
  assert.equal(find(Puzzle.tick(state, 0), 'unstable'), undefined);
  // In the open a beam ends after MAX_BEAM tiles.
  const long = makeState(['.'.repeat(80), 'e' + '.'.repeat(79), '@' + '.'.repeat(79)], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }) },
  });
  assert.equal(Puzzle.traceBeam(long, 0).path.length / 2, 60);
  assert.deepEqual(long.beams, [{ emitter: 0, x0: 0, y0: 1, x1: 60, y1: 1 }]);
});

// ---------------------------------------------------------------- mirror

// DESIGN 6.3, written out: travel direction in, travel direction out.
/** @type {Record<string, Record<string, string>>} */
const MIRROR_MAP = {
  '/': { 'e': 'n', 'n': 'e', 'w': 's', 's': 'w' },
  '\\': { 'e': 's', 's': 'e', 'w': 'n', 'n': 'w' },
};
/** @type {Record<string, number[]>} */
const DIRS = { 'n': [0, -1], 'e': [1, 0], 's': [0, 1], 'w': [-1, 0] };

test('mirror: a beam turns by the DESIGN 6.3 mapping, for both orientations and all four directions', () => {
  for (const orientation of ['/', '\\']) {
    for (const dir of ['n', 'e', 's', 'w']) {
      // The emitter stands three tiles from the mirror at 4,4 and fires at it.
      const emitterX = 4 - DIRS[dir][0] * 3,
        emitterY = 4 - DIRS[dir][1] * 3;
      const rows = Array.from({ length: 9 }, (_row, y) => (y === 0 || y === 8 ? '#########' : '#.......#'));
      const state = makeState(rows, {
        objects: [
          { type: 'emitter', x: emitterX, y: emitterY, dir },
          { type: 'mirror', x: 4, y: 4, orient: orientation },
        ],
      });
      const out = MIRROR_MAP[orientation][dir];
      const end = [4 + DIRS[out][0] * 3, 4 + DIRS[out][1] * 3];
      assert.deepEqual(
        state.beams,
        [
          { emitter: 0, x0: emitterX, y0: emitterY, x1: 4, y1: 4 },
          { emitter: 0, x0: 4, y0: 4, x1: end[0], y1: end[1] },
        ],
        orientation + ' ' + dir,
      );
      const path = Puzzle.traceBeam(state, 0).path;
      assert.deepEqual(path.slice(-2), end, orientation + ' ' + dir);
    }
  }
});

test('mirror: with Prism a player shot reflects by the same mapping; without Prism the mirror stops it', () => {
  for (const orientation of ['/', '\\']) {
    for (const dir of ['n', 'e', 's', 'w']) {
      const playerX = 4 - DIRS[dir][0] * 2,
        playerY = 4 - DIRS[dir][1] * 2;
      const rows = Array.from({ length: 9 }, (_row, y) => (y === 0 || y === 8 ? '#########' : '#.......#'));
      const definition = room(rows, { objects: [{ type: 'mirror', x: 4, y: 4, orient: orientation }] });
      definition.spawns.default = [playerX, playerY];
      const out = MIRROR_MAP[orientation][dir];
      const state = Puzzle.createState(definition, { relics: { prism: true } });
      const hit = Puzzle.shotHit(state, 4, 4, { dir, prism: true });
      assert.equal(hit.result, 'reflect');
      assert.equal(hit.dir, out, orientation + ' ' + dir);
      assert.deepEqual(hit.events, []);
      const trace = Puzzle.traceShot(state, playerX, playerY, dir, 5);
      assert.equal(trace.hit, null);
      assert.deepEqual(trace.path.slice(2, 4), [4, 4]);
      assert.deepEqual(trace.path.slice(4, 6), [4 + DIRS[out][0], 4 + DIRS[out][1]], orientation + ' ' + dir);
      const plain = Puzzle.createState(definition);
      assert.equal(Puzzle.shotHit(plain, 4, 4, { dir, prism: false }).result, 'stop');
      assert.deepEqual(Puzzle.traceShot(plain, playerX, playerY, dir, 5), {
        path: [playerX + DIRS[dir][0], playerY + DIRS[dir][1], 4, 4],
        hit: { x: 4, y: 4, index: 0 },
      });
    }
  }
});

test('mirror: E flips it between / and \\ unless fixed. Solid', () => {
  const state = makeState(['######', '#@M.m#', '######'], {
    legend: { 'm': legendEntry({ type: 'mirror', orient: '\\', fixed: true }) },
  });
  const [mirror, fixedMirror] = ofType(state, 'mirror');
  assert.equal(Puzzle.walkable(state, 2, 1), false);
  assert.deepEqual(
    Puzzle.flipMirror(state, 2, 1)
      .map(eventFields)
      .map((event) => [event.type, event.index, event.orientation]),
    [['mirror', mirror.index, '\\']],
  );
  assert.equal(mirror.orientation, '\\');
  assert.equal(mirror.orientation0, '/');
  Puzzle.flipMirror(state, 2, 1);
  assert.equal(mirror.orientation, '/');
  assert.deepEqual(Puzzle.flipMirror(state, 4, 1), []);
  assert.equal(fixedMirror.orientation, '\\');
  assert.deepEqual(Puzzle.flipMirror(state, 3, 1), [], 'no mirror there');
  assert.deepEqual(Puzzle.flipMirror(state, -4, /** @type {number} */ (/** @type {unknown} */ ('x'))), []); // a string y
});

test('mirror: flipping one re-routes the beam at once', () => {
  const state = makeState(['#######', '#..r..#', '#e.M..#', '#..q..#', '#@....#', '#######'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'r': legendEntry({ type: 'receptor', group: 'R' }),
      'q': legendEntry({ type: 'receptor', group: 'Q' }),
    },
  });
  assert.deepEqual([Puzzle.signal(state, 'R'), Puzzle.signal(state, 'Q')], [true, false]);
  const events = Puzzle.flipMirror(state, 3, 2);
  assert.deepEqual(names(events), ['mirror', 'beams', 'receptor', 'receptor', 'signal', 'signal']);
  assert.deepEqual([Puzzle.signal(state, 'R'), Puzzle.signal(state, 'Q')], [false, true]);
});

// ---------------------------------------------------------------- receptor

test('receptor: active while a beam hits it. Solid. Stops shots', () => {
  const state = makeState(['#######', '#e.B.r#', '#@....#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  const receptor = recordAt(state, 5, 1, 'receptor');
  assert.equal(receptor.on, false);
  assert.equal(Puzzle.walkable(state, 5, 1), false);
  assert.equal(Puzzle.shotHit(state, 5, 1, { dir: 'e', kindle: true, prism: true }).result, 'stop');
  assert.equal(receptor.on, false, 'a shot does not activate a receptor');
  assert.deepEqual(
    Puzzle.tryPush(state, 3, 1, 's')
      .filter((event) => event.type === 'receptor')
      .map((event) => [event.index, event.on]),
    [[receptor.index, true]],
  );
  assert.equal(Puzzle.signal(state, 'A'), true);
  // And off again when something cuts the beam.
  const blockedState = makeState(['#######', '#e...r#', '#..B..#', '#..@..#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(recordAt(blockedState, 5, 1, 'receptor').on, true);
  assert.deepEqual(
    Puzzle.tryPush(blockedState, 3, 2, 'n')
      .filter((event) => event.type === 'receptor')
      .map((event) => event.on),
    [false],
  );
  assert.equal(Puzzle.signal(blockedState, 'A'), false);
});

// ---------------------------------------------------------------- rune

test('rune: entering its tile toggles it and the orthogonally adjacent runes of the same group', () => {
  const state = makeState(['#######', '#.aua.#', '#@uuub#', '#.aua.#', '#######'], {
    legend: {
      'u': legendEntry({ type: 'rune', group: 'A' }),
      'a': legendEntry({ type: 'rune', group: 'A' }),
      'b': legendEntry({ type: 'rune', group: 'B' }),
    },
  });
  const lit = () =>
    state.objects
      .filter((record) => record.type === 'rune' && record.lit)
      .map((record) => record.x + ',' + record.y)
      .sort();
  Puzzle.movePlayer(state, 2, 2);
  assert.deepEqual(lit(), ['2,1', '2,2', '2,3', '3,2'], 'itself and its neighbors');
  const events = Puzzle.movePlayer(state, 3, 2);
  assert.equal(events.filter((event) => event.type === 'rune').length, 5);
  assert.deepEqual(lit(), ['2,1', '2,3', '3,1', '3,3', '4,2'], 'not the diagonal ones');
  Puzzle.movePlayer(state, 4, 2);
  assert.equal(recordAt(state, 5, 2, 'rune').lit, false, 'a rune of another group next to it is left alone');
  assert.equal(Puzzle.walkable(state, 3, 2), true);
});

test('rune: the signal is ON when all runes of the group are lit; `lit` sets the start', () => {
  const state = makeState(['######', '#@uv.#', '######'], {
    legend: {
      'u': legendEntry({ type: 'rune', group: 'A' }),
      'v': legendEntry({ type: 'rune', group: 'A', lit: true }),
    },
  });
  assert.deepEqual(
    ofType(state, 'rune').map((rune) => [rune.lit, rune.lit0]),
    [
      [false, false],
      [true, true],
    ],
  );
  assert.equal(Puzzle.signal(state, 'A'), false);
  Puzzle.movePlayer(state, 2, 1);
  assert.deepEqual(
    ofType(state, 'rune').map((rune) => rune.lit),
    [true, false],
  );
  Puzzle.movePlayer(state, 3, 1);
  assert.deepEqual(
    ofType(state, 'rune').map((rune) => rune.lit),
    [false, true],
  );
  Puzzle.movePlayer(state, 4, 1);
  Puzzle.movePlayer(state, 3, 1);
  Puzzle.movePlayer(state, 4, 1);
  assert.deepEqual(
    ofType(state, 'rune').map((rune) => rune.lit),
    [true, false],
  );
});

test('rune: a single rune is solved by stepping on it; staying put or being placed does not toggle', () => {
  const state = makeState(['#####', '#@u.#', '#####'], {
    legend: { 'u': legendEntry({ type: 'rune', group: 'A' }) },
    puzzle: goalOnly('group:A'),
  });
  assert.deepEqual(Puzzle.placePlayer(state, 2, 1), [], 'placePlayer: plates only, runes do not toggle');
  assert.equal(recordNo(state, 0, 'rune').lit, false);
  Puzzle.placePlayer(state, 1, 1);
  assert.deepEqual(names(Puzzle.movePlayer(state, 2, 1)), ['rune', 'signal', 'solved']);
  assert.deepEqual(Puzzle.movePlayer(state, 2, 1), [], 'the same tile again is not entering it');
  assert.equal(recordNo(state, 0, 'rune').lit, true);
});

test('rune: a pushed block does not toggle it, and may rest on it', () => {
  const state = makeState(['######', '#@Bu.#', '######'], {
    legend: { 'u': legendEntry({ type: 'rune', group: 'A' }) },
  });
  assert.deepEqual(names(Puzzle.tryPush(state, 2, 1, 'e')), ['block_move']);
  assert.equal(recordAt(state, 3, 1, 'rune').lit, false);
});

// ---------------------------------------------------------------- reset (DESIGN 6.3, section 9 item 6)

const KITCHEN = [
  '################',
  '#@.B.P..G..R...#',
  '#..B.~..o..L...#',
  '#S.s.F.1.2.f.%.#',
  '#e..M...r..u.v.#',
  '#.iiii....B....#',
  '#..............#',
  '################',
];
const KITCHEN_EXTRA = {
  legend: {
    's': legendEntry({ type: 'switch', group: 'T', mode: 'timed', time: 2 }),
    1: legendEntry({ type: 'brazier', group: 'O', order: 1 }),
    2: legendEntry({ type: 'brazier', group: 'O', order: 2 }),
    'f': legendEntry({ type: 'brazier', group: 'F', timed: 3 }),
    'e': legendEntry({ type: 'emitter', dir: 'e' }),
    'r': legendEntry({ type: 'receptor', group: 'R' }),
    'u': legendEntry({ type: 'rune', group: 'U' }),
    'v': legendEntry({ type: 'rune', group: 'U', lit: true }),
  },
  puzzle: goalOnly('group:A&group:R'),
};

test('reset: restores every block, changed tile, mirror, rune, brazier, switch, timer and bramble, and puts the hero back on the entry spawn', () => {
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const first = snap(state),
    hashBefore = Puzzle.hashState(state);
  Puzzle.tryPush(state, 3, 2, 'e');
  Puzzle.tryPush(state, 4, 2, 'e'); // sinks: bridge at 5,2
  Puzzle.tryPush(state, 3, 1, 'e');
  Puzzle.shotHit(state, 1, 3, { dir: 's' });
  Puzzle.shotHit(state, 3, 3, { dir: 's' });
  Puzzle.shotHit(state, 5, 3, { dir: 's', kindle: true });
  Puzzle.shotHit(state, 7, 3, { dir: 's', kindle: true });
  Puzzle.shotHit(state, 11, 3, { dir: 's', kindle: true });
  Puzzle.shotHit(state, 13, 3, { dir: 's', kindle: true });
  Puzzle.flipMirror(state, 4, 4);
  Puzzle.movePlayer(state, 11, 5);
  Puzzle.movePlayer(state, 11, 4);
  Puzzle.tick(state, 1.3);
  assert.notEqual(Puzzle.hashState(state), hashBefore);
  assert.equal(tileAt(state, 5, 2), Puzzle.Tile.BRIDGE);
  const events = Puzzle.reset(state);
  assert.deepEqual(
    events.map((event) => Object.assign({}, event)),
    [
      { type: 'reset', delay: 0 },
      { type: 'tile', x: 5, y: 2, tile: Puzzle.Tile.WATER, delay: 0 },
    ],
  );
  assert.deepEqual(snap(state), first);
  assert.equal(Puzzle.hashState(state), hashBefore);
  assert.deepEqual([state.player.x, state.player.y], [1, 1]);
  assert.equal(state.time, 0);
});

// DESIGN 6.3 `reset` (decided 2026-12-17): reset keeps working after the room is solved.
const SOLVED_ROOM = ['#########', '#@BP.G.R#', '#.B~..D.#', '#########'];
const SOLVED_EXTRA = {
  legend: { 'D': legendEntry({ type: 'door', lock: 'group:A', latch: true }) },
  puzzle: goalOnly('group:A'),
};

test('reset in a solved room: every piece, changed tile and the hero go back, and the room stays solved', () => {
  const state = makeState(SOLVED_ROOM, SOLVED_EXTRA);
  Puzzle.tryPush(state, 2, 2, 'e'); // sinks: bridge at 3,2
  assert.deepEqual(
    names(Puzzle.tryPush(state, 2, 1, 'e')).filter((name) => name === 'solved'),
    ['solved'],
  );
  Puzzle.movePlayer(state, 6, 1);
  Puzzle.tick(state, 2);
  assert.equal(state.solved, true);
  assert.equal(tileAt(state, 3, 2), Puzzle.Tile.BRIDGE);
  const events = Puzzle.reset(state);
  assert.deepEqual(
    events.map((event) => Object.assign({}, event)),
    [
      { type: 'reset', delay: 0 },
      { type: 'tile', x: 3, y: 2, tile: Puzzle.Tile.WATER, delay: 0 },
    ],
    'reset happens, and the room is not "solved" a second time',
  );
  const blocks = ofType(state, 'block');
  assert.deepEqual(
    blocks.map((block) => [block.x, block.y, block.gone]),
    [
      [2, 1, false],
      [2, 2, false],
    ],
    'the blocks are back, the sunk one too',
  );
  assert.equal(tileAt(state, 3, 2), Puzzle.Tile.WATER);
  assert.equal(recordAt(state, 3, 1, 'plate').on, false, 'nothing stands on the plate');
  assert.deepEqual([state.player.x, state.player.y], [1, 1], 'the hero is back on the entry spawn');
  assert.equal(state.time, 0);
  assert.equal(state.solved, true, 'still solved');
  assert.equal(Puzzle.signal(state, 'A'), true, 'the goal group still reads ON');
  assert.equal(recordAt(state, 5, 1, 'gate').open, true, 'the goal gate is still open');
  assert.equal(recordAt(state, 6, 2, 'door').open, true, 'the latched door is still open');
});

test('reset in a solved room: the state equals a fresh entry into that solved room', () => {
  const state = makeState(SOLVED_ROOM, SOLVED_EXTRA, ALL);
  Puzzle.tryPush(state, 2, 2, 'e');
  Puzzle.tryPush(state, 2, 1, 'e');
  Puzzle.movePlayer(state, 6, 1);
  Puzzle.movePlayer(state, 7, 1);
  assert.equal(state.solved, true);
  const door = recordAt(state, 6, 2, 'door');
  Puzzle.reset(state);
  // What the save holds for this room: the solved flag and the latched door's flag (5.3).
  const fresh = makeState(SOLVED_ROOM, SOLVED_EXTRA, Object.assign({ solved: true, flags: { [door.key]: true } }, ALL));
  assert.deepEqual(snap(state), snap(fresh));
  assert.equal(Puzzle.hashState(state), Puzzle.hashState(fresh));
  // The same through apply, and from a room that was entered solved.
  Puzzle.tryPush(fresh, 2, 1, 'e');
  Puzzle.movePlayer(fresh, 4, 2);
  assert.notEqual(Puzzle.hashState(fresh), Puzzle.hashState(state));
  assert.deepEqual(names(Puzzle.apply(fresh, { type: 'reset' })), ['reset']);
  assert.deepEqual(snap(fresh), snap(state));
});

test('reset in a solved room: a stone pushed the wrong way on a later visit comes back (the hero cannot be stranded)', () => {
  // Pushed east twice the stone ends against the wall and can never be moved again.
  const rows = ['#######', '#@.B.P#', '###.###', '#######'];
  const state = makeState(rows, { puzzle: goalOnly('group:A') }, { solved: true });
  Puzzle.movePlayer(state, 2, 1);
  Puzzle.tryPush(state, 3, 1, 'e');
  Puzzle.tryPush(state, 4, 1, 'e');
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [5, 1]);
  assert.equal(Puzzle.canPush(state, 5, 1, 'e'), false);
  assert.ok(
    Puzzle.actions(state).some((action) => action.type === 'reset'),
    'actions() offers reset in a solved room',
  );
  Puzzle.reset(state);
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [3, 1]);
  assert.equal(state.solved, true);
});

test('reset can never clear solved: not with the goal inputs off, not repeated, not with timers, not through apply', () => {
  const state = makeState(['########', '#@BP.sG#', '########'], {
    legend: { s: legendEntry({ type: 'switch', group: 'T', mode: 'timed', time: 1 }) },
    puzzle: goalOnly('group:A&group:T'),
  });
  Puzzle.tryPush(state, 2, 1, 'e');
  Puzzle.shotHit(state, 5, 1, { dir: 'e' });
  assert.equal(state.solved, true);
  for (let k = 0; k < 5; k++) {
    Puzzle.reset(state);
    assert.equal(state.solved, true);
    assert.equal(recordAt(state, 3, 1, 'plate').on, false);
    assert.equal(recordAt(state, 5, 1, 'switch').on, false);
    assert.equal(Puzzle.signal(state, 'A'), true);
    assert.equal(Puzzle.signal(state, 'T'), true);
    Puzzle.tick(state, 3);
    Puzzle.apply(state, { type: 'reset' });
    assert.equal(state.solved, true);
    Puzzle.tryPush(state, 2, 1, 'e');
    Puzzle.tryPush(state, 3, 1, 'e'); // on the plate and off it again
    assert.equal(state.solved, true);
  }
  const copy = Puzzle.cloneState(state);
  Puzzle.reset(copy);
  assert.equal(copy.solved, true);
});

test('reset: the rune itself is a floor glyph: walkable, shots and beams pass, and it has a record', () => {
  const state = makeState(['#######', '#e.R.r#', '#@....#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(Puzzle.walkable(state, 3, 1), true);
  assert.equal(recordAt(state, 5, 1, 'receptor').on, true);
  assert.equal(state.floorAt[1 * 7 + 3], recordAt(state, 3, 1, 'reset').index);
  assert.equal(Puzzle.shotHit(state, 3, 1, { dir: 'e' }).result, 'pass');
});

test('reset: runtime inputs (external) and relics are not puzzle state and stay as they are', () => {
  const state = makeState(['######', '#@BP.#', '######'], {}, { external: { enemies: true } });
  Puzzle.setRelics(state, { kindle: true });
  Puzzle.tryPush(state, 2, 1, 'e');
  Puzzle.reset(state);
  assert.equal(state.external.enemies, true);
  assert.equal(state.relics.kindle, true);
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [2, 1]);
});

// ---------------------------------------------------------------- static objects

test('chest, npc, torch, tablet, sign, waystone, pot and node are solid: they stop walking, pushes, shots and beams', () => {
  const state = makeState(['##########', '#@CNtagYpn', '##########'], {
    legend: {
      'N': legendEntry({ type: 'npc', id: 'maren' }),
      'a': legendEntry({ type: 'tablet', codex: 'tab_tw_1' }),
      'g': legendEntry({ type: 'sign', text: 'x' }),
    },
  });
  assert.deepEqual(
    state.objects.map((record) => record.type + ':' + ('src' in record ? record.src : '')),
    [
      'static:chest',
      'static:npc',
      'static:torch',
      'static:tablet',
      'static:sign',
      'static:waystone',
      'static:pot',
      'static:node',
    ],
  );
  for (let x = 2; x <= 9; x++) {
    assert.equal(Puzzle.walkable(state, x, 1), false);
    assert.equal(Puzzle.shotHit(state, x, 1, { dir: 'e', kindle: true, prism: true }).result, 'stop');
  }
});

test('setStatic: a pot that breaks stops being solid, and a beam it blocked goes through', () => {
  const state = makeState(['#######', '#e.p.r#', '#@....#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(recordAt(state, 5, 1, 'receptor').on, false);
  const events = Puzzle.setStatic(state, 3, 1, false);
  assert.deepEqual(names(events), ['beams', 'receptor', 'signal']);
  assert.equal(recordAt(state, 3, 1, 'static').solid, false);
  assert.equal(Puzzle.walkable(state, 3, 1), true);
  Puzzle.setStatic(state, 3, 1, true);
  assert.equal(Puzzle.walkable(state, 3, 1), false);
  assert.equal(recordAt(state, 5, 1, 'receptor').on, false);
  assert.deepEqual(Puzzle.setStatic(state, 2, 1, false), [], 'no static object there');
  // A string x and a null y, which the type forbids.
  const [badX, badY] = /** @type {number[]} */ (/** @type {unknown} */ (['a', null]));
  assert.deepEqual(Puzzle.setStatic(state, badX, badY, false), []);
});

// ---------------------------------------------------------------- ice (DESIGN 6.4)

test('ice: slideDest stops on the last ice tile when the next is not walkable', () => {
  const state = makeState(['########', '#@iiii##', '########']);
  assert.deepEqual(Puzzle.slideDest(state, 2, 1, 'e'), { x: 5, y: 1 });
  const blockState = makeState(['#########', '#@iiiBi.#', '#########'], {
    legend: { 'B': legendEntry({ type: 'block' }, 'ice') },
  });
  assert.deepEqual(
    Puzzle.slideDest(blockState, 2, 1, 'e'),
    { x: 4, y: 1 },
    'a block on the ice stops the slide; it is not pushed',
  );
  const gap = makeState(['########', '#@iio.##', '########']);
  assert.deepEqual(
    Puzzle.slideDest(gap, 2, 1, 'e'),
    { x: 3, y: 1 },
    'a pit is not walkable: stop on the last ice tile',
  );
});

test('ice: slideDest steps onto walkable floor after the ice and stops there', () => {
  const state = makeState(['#########', '#@iii..i#', '#########']);
  assert.deepEqual(Puzzle.slideDest(state, 2, 1, 'e'), { x: 5, y: 1 });
  assert.deepEqual(Puzzle.slideDest(state, 4, 1, 'w'), { x: 1, y: 1 });
  assert.deepEqual(Puzzle.slideDest(state, 1, 1, 'e'), { x: 1, y: 1 }, 'not on ice: no slide');
  assert.deepEqual(Puzzle.slideDest(state, 3, 1, 'n'), { x: 3, y: 1 }, 'a wall right away: stays');
  assert.deepEqual(Puzzle.slideDest(state, 3, 1, 'q'), { x: 3, y: 1 });
});

test('ice: a step onto ice slides, in every direction, and the hero keeps control on the tile where the slide ends', () => {
  const rows = ['#######', '#.....#', '#.iii.#', '#.iii.#', '#.iii.#', '#.....#', '#######'];
  for (const [from, dir, to] of /** @type {[number[], string, number[]][]} */ ([
    [[1, 3], 'e', [5, 3]],
    [[5, 3], 'w', [1, 3]],
    [[3, 1], 's', [3, 5]],
    [[3, 5], 'n', [3, 1]],
  ])) {
    const definition = room(rows);
    definition.spawns.default = from;
    const state = Puzzle.createState(definition);
    assert.ok(Puzzle.apply(state, { type: 'step', dir }));
    assert.deepEqual([state.player.x, state.player.y], to, dir);
    assert.equal(state.time, Puzzle.ACTION_TIME.step);
  }
});

test('ice: a slide that ends on a plate or a rune works it; a gate in the way stops the slide', () => {
  const state = makeState(['#########', '#@iiiP.G#', '#########']);
  Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual([state.player.x, state.player.y], [5, 1]);
  assert.equal(recordAt(state, 5, 1, 'plate').on, true);
  const iceState = makeState(['########', '#@iiiG.#', '########']);
  Puzzle.apply(iceState, { type: 'step', dir: 'e' });
  assert.deepEqual([iceState.player.x, iceState.player.y], [4, 1]);
});

// ---------------------------------------------------------------- relics (DESIGN 6.5)

test('Kindle: only kindled shots light braziers and burn brambles (apply uses the relics of the state)', () => {
  const rows = ['#######', '#F.@.%#', '#######'];
  const withoutKindle = makeState(rows);
  assert.equal(Puzzle.apply(withoutKindle, { type: 'shoot', dir: 'w' }), null);
  assert.equal(Puzzle.apply(withoutKindle, { type: 'shoot', dir: 'e' }), null);
  const yes = makeState(rows, {}, KINDLE);
  assert.deepEqual(names(Puzzle.apply(yes, { type: 'shoot', dir: 'w' })), ['brazier', 'signal']);
  assert.deepEqual(names(Puzzle.apply(yes, { type: 'shoot', dir: 'e' })), ['bramble']);
  Puzzle.setRelics(withoutKindle, { kindle: true });
  assert.ok(Puzzle.apply(withoutKindle, { type: 'shoot', dir: 'w' }), 'setRelics turns it on');
});

test('Windstep: a blink crosses 1 to 3 gap tiles of pit, water or lava and lands on the walkable tile after them (section 9, item 2)', () => {
  const windstep = { relics: { windstep: true } };
  for (const gap of ['o', '~', 'L', 'oo', 'o~', 'o~L', 'LLL']) {
    const state = makeState(
      ['#########', '#@' + gap + '.....#'.slice(0, 7 - gap.length) + '#', '#########'].map((row) => row.slice(0, 9)),
      {},
      windstep,
    );
    assert.deepEqual(Puzzle.blinkDest(state, 1, 1, 'e'), { x: 2 + gap.length, y: 1 }, gap);
  }
  const four = makeState(['########', '#@oooo.#', '########'], {}, windstep);
  assert.equal(Puzzle.blinkDest(four, 1, 1, 'e'), null, 'four gap tiles are too many');
  const none = makeState(['########', '#@.o...#', '########'], {}, windstep);
  assert.equal(Puzzle.blinkDest(none, 1, 1, 'e'), null, 'the gap must start on the next tile');
  assert.deepEqual(Puzzle.blinkDest(none, 2, 1, 'e'), { x: 4, y: 1 });
  assert.deepEqual(Puzzle.blinkDest(none, 4, 1, 'w'), { x: 2, y: 1 }, 'and back');
});

test('Windstep: no landing on a wall, a solid object or outside; and nothing without the relic', () => {
  const windstep = { relics: { windstep: true } };
  assert.equal(Puzzle.blinkDest(makeState(['######', '#@oo##', '######'], {}, windstep), 1, 1, 'e'), null);
  assert.equal(Puzzle.blinkDest(makeState(['######', '#@oB.#', '######'], {}, windstep), 1, 1, 'e'), null);
  assert.equal(Puzzle.blinkDest(makeState(['######', '#@oG.#', '######'], {}, windstep), 1, 1, 'e'), null);
  assert.equal(Puzzle.blinkDest(makeState(['.@oo'], {}, windstep), 1, 0, 'e'), null);
  const state = makeState(['######', '#@o..#', '######']);
  assert.equal(Puzzle.blinkDest(state, 1, 1, 'e'), null, 'without Windstep those tiles stop a dash');
  assert.equal(Puzzle.apply(state, { type: 'blink', dir: 'e' }), null);
  Puzzle.setRelics(state, { windstep: true });
  assert.ok(Puzzle.apply(state, { type: 'blink', dir: 'e' }));
  assert.deepEqual([state.player.x, state.player.y], [3, 1]);
  assert.equal(state.time, Puzzle.ACTION_TIME.blink);
});

test('Windstep: a blink that lands on a plate or a rune works it, and one that lands on ice slides on', () => {
  const windstep = { relics: { windstep: true } };
  const state = makeState(['#######', '#@ooP.#', '#######'], {}, windstep);
  assert.deepEqual(names(Puzzle.apply(state, { type: 'blink', dir: 'e' })), ['plate', 'signal']);
  const icy = makeState(['########', '#@oiii.#', '########'], {}, windstep);
  Puzzle.apply(icy, { type: 'blink', dir: 'e' });
  assert.deepEqual([icy.player.x, icy.player.y], [6, 1]);
});

test('Prism: traceShot follows mirrors only with the relic, unlimited within the range', () => {
  const rows = ['#######', '#W...S#', '#.....#', '#M...W#', '#@....#', '#######'];
  const state = makeState(rows, {}, { relics: { prism: true } });
  // North onto '/' at 1,3: north becomes east. East to the '\' at 5,3: east becomes south, into 5,4 and the wall.
  assert.deepEqual(Puzzle.traceShot(state, 1, 4, 'n', 20), { path: [1, 3, 2, 3, 3, 3, 4, 3, 5, 3, 5, 4], hit: null });
  Puzzle.flipMirror(state, 5, 3);
  // Now '/' at 5,3: east becomes north, up to the switch.
  const trace = Puzzle.traceShot(state, 1, 4, 'n', 20);
  assert.deepEqual(trace.path, [1, 3, 2, 3, 3, 3, 4, 3, 5, 3, 5, 2, 5, 1]);
  assert.deepEqual(trace.hit, { x: 5, y: 1, index: recordAt(state, 5, 1, 'switch').index });
  assert.equal(trace.path.length / 2, 7);
  assert.ok(Puzzle.apply(state, { type: 'shoot', dir: 'n' }), 'seven tiles of path: still a puzzle shot');
  assert.equal(recordAt(state, 5, 1, 'switch').on, true);
  assert.equal(Puzzle.traceShot(state, 1, 4, 'n', 6).hit, null, 'out of range one tile earlier');
  const plain = makeState(rows);
  assert.deepEqual(Puzzle.traceShot(plain, 1, 4, 'n', 20), {
    path: [1, 3],
    hit: { x: 1, y: 3, index: recordAt(plain, 1, 3, 'mirror').index },
  });
});

// ---------------------------------------------------------------- traceShot

test('traceShot: passes pit, water, lava, ice and bridge; stops at walls, pillars and the void; counts tiles of path', () => {
  const state = makeState(['#########', '#@o~Li=S#', '#########']);
  assert.deepEqual(Puzzle.traceShot(state, 1, 1, 'e', 7), {
    path: [2, 1, 3, 1, 4, 1, 5, 1, 6, 1, 7, 1],
    hit: { x: 7, y: 1, index: 0 },
  });
  assert.deepEqual(Puzzle.traceShot(state, 1, 1, 'e', 5), { path: [2, 1, 3, 1, 4, 1, 5, 1, 6, 1], hit: null });
  assert.deepEqual(
    Puzzle.traceShot(state, 1, 1, 'e'),
    Puzzle.traceShot(state, 1, 1, 'e', Puzzle.MAX_PUZZLE_SHOT),
    'the default range is the puzzle range',
  );
  assert.deepEqual(Puzzle.traceShot(state, 1, 1, 'w', 7), { path: [], hit: null });
  assert.deepEqual(Puzzle.traceShot(state, 1, 1, 'x', 7), { path: [], hit: null });
  for (const symbol of ['#', 'T', ' ']) {
    const shotState = makeState(['#######', '#@.' + symbol + '.S#', '#######']);
    assert.deepEqual(Puzzle.traceShot(shotState, 1, 1, 'e', 7), { path: [2, 1], hit: null }, "'" + symbol + "'");
  }
  const before = snap(state);
  Puzzle.traceShot(state, 1, 1, 'e', 7);
  Puzzle.traceBeam(state, 0);
  Puzzle.blinkDest(state, 1, 1, 'e');
  Puzzle.slideDest(state, 5, 1, 'e');
  Puzzle.canPush(state, 2, 1, 'e');
  Puzzle.walkable(state, 2, 1);
  Puzzle.signal(state, 'A');
  Puzzle.actions(state);
  Puzzle.hashState(state);
  Puzzle.cloneState(state);
  assert.deepEqual(snap(state), before, 'queries change nothing');
});

test('the 7-tile rule: apply refuses a shot whose target is more than MAX_PUZZLE_SHOT tiles of path away', () => {
  const near = makeState(['##########', '#@......S#', '##########']);
  assert.ok(Puzzle.apply(near, { type: 'shoot', dir: 'e' }), 'the switch is the 7th tile');
  const far = makeState(['###########', '#@.......S#', '###########']);
  assert.equal(Puzzle.apply(far, { type: 'shoot', dir: 'e' }), null, 'the switch is the 8th tile');
});

// ---------------------------------------------------------------- solved

test('solved: set when every goal group is ON; then the goal groups read ON forever', () => {
  const state = makeState(['########', '#@BP.Gp#', '########'], {
    legend: { 'p': legendEntry({ type: 'plate', group: 'B' }) },
    puzzle: goalOnly('group:A & group:B'),
  });
  assert.deepEqual(state.goal, ['A', 'B']);
  Puzzle.tryPush(state, 2, 1, 'e');
  assert.equal(Puzzle.signal(state, 'A'), true);
  assert.equal(state.solved, false, 'one goal group of two');
  // The second weight is the hero, who has walked round onto plate B.
  Puzzle.placePlayer(state, 5, 1);
  const events = Puzzle.movePlayer(state, 6, 1);
  assert.deepEqual(names(events), ['plate', 'signal', 'solved']);
  assert.equal(state.solved, true);
  Puzzle.movePlayer(state, 5, 1);
  assert.equal(Puzzle.signal(state, 'B'), true, 'the goal group stays ON after the hero steps off');
  assert.equal(recordAt(state, 6, 1, 'plate').on, false, 'the plate itself is honest');
  assert.equal(recordAt(state, 5, 1, 'gate').open, true);
});

test('solved: a room with no puzzle is never solved, and a goal group with no inputs never turns on', () => {
  const state = makeState(['#####', '#@P.#', '#####']);
  Puzzle.movePlayer(state, 2, 1);
  assert.deepEqual(state.goal, []);
  assert.equal(state.solved, false);
  const otherGoal = makeState(['#####', '#@P.#', '#####'], { puzzle: goalOnly('group:Q') });
  Puzzle.movePlayer(otherGoal, 2, 1);
  assert.equal(otherGoal.solved, false);
  assert.deepEqual(otherGoal.groups, ['A', 'Q']);
});

test('solved: options.solved rebuilds a solved room: pieces at their start, goal gates and doors open, reset still on (section 9, item 8)', () => {
  const state = makeState(
    ['########', '#@BP.GD#', '########'],
    { legend: { 'D': legendEntry({ type: 'door', lock: 'solved' }) }, puzzle: goalOnly('group:A') },
    { solved: true },
  );
  assert.equal(state.solved, true);
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [2, 1], 'the block is back at its start');
  assert.equal(recordAt(state, 3, 1, 'plate').on, false);
  assert.equal(Puzzle.signal(state, 'A'), true);
  assert.equal(recordAt(state, 5, 1, 'gate').open, true);
  assert.equal(recordAt(state, 6, 1, 'door').open, true);
  const first = snap(state);
  assert.deepEqual(names(Puzzle.reset(state)), ['reset']);
  assert.deepEqual(snap(state), first);
});

// ---------------------------------------------------------------- settle

test('settle: a chain of causes settles inside one call (plate, emitter, beam, receptor, gate)', () => {
  const state = makeState(['#########', '#a....r.#', '#@P...G.#', '#########'], {
    legend: {
      'a': legendEntry({ type: 'emitter', dir: 'e', group: 'A' }),
      'r': legendEntry({ type: 'receptor', group: 'R' }),
      'G': legendEntry({ type: 'gate', group: 'R' }),
    },
  });
  const events = Puzzle.movePlayer(state, 2, 2);
  assert.deepEqual(names(events), ['plate', 'signal', 'emitter', 'beams', 'receptor', 'signal', 'gate']);
  assert.equal(find(events, 'unstable'), undefined);
  assert.equal(recordAt(state, 6, 2, 'gate').open, true);
  assert.deepEqual(names(Puzzle.movePlayer(state, 3, 2)), [
    'plate',
    'signal',
    'emitter',
    'beams',
    'receptor',
    'signal',
    'gate',
  ]);
  assert.equal(recordAt(state, 6, 2, 'gate').open, false);
});

test('settle: a room that cannot settle returns the `unstable` event (section 9, item 15)', () => {
  // The beam through the gate lights the receptor, which closes the gate, which cuts the beam, which opens the gate.
  const state = makeState(['#######', '#e.g.r#', '#@....#', '#######'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'g': legendEntry({ type: 'gate', group: 'A', invert: true }),
      'r': legendEntry({ type: 'receptor', group: 'A' }),
    },
  });
  assert.equal(find(Puzzle.tick(state, 0), 'unstable')?.type, 'unstable');
  assert.ok(find(Puzzle.reset(state), 'unstable'), 'reset reports it for the entry state');
  assert.ok(find(Puzzle.movePlayer(state, 2, 2), 'unstable'));
  const calm = makeState(['#######', '#e.G.r#', '#@....#', '#######'], {
    legend: { 'e': legendEntry({ type: 'emitter', dir: 'e' }), 'r': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(find(Puzzle.tick(calm, 0), 'unstable'), undefined);
  assert.equal(recordAt(calm, 3, 1, 'gate').open, false, 'a loop that can rest either way starts closed');
});

// A loop that only runs while the plate is down: the plate turns the emitter on, the beam through the
// open gate lights the receptor, the receptor closes the gate, the gate cuts the beam.
const LOOP_ROOM = ['#######', '#e.g.r#', '#@q...#', '#######'];
const LOOP_EXTRA = {
  legend: {
    'e': legendEntry({ type: 'emitter', dir: 'e', group: 'P' }),
    'q': legendEntry({ type: 'plate', group: 'P' }),
    'g': legendEntry({ type: 'gate', group: 'A', invert: true }),
    'r': legendEntry({ type: 'receptor', group: 'A' }),
  },
};

test('state.unstable: true when the last change did not settle, the same answer as the `unstable` event', () => {
  const state = makeState(LOOP_ROOM, LOOP_EXTRA);
  assert.equal(state.unstable, false, 'the entry state rests');
  const events = Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.ok(find(events, 'unstable'));
  assert.equal(state.unstable, true);
  const copy = Puzzle.cloneState(state);
  assert.equal(copy.unstable, true, 'a copy carries it');
  assert.equal(Puzzle.apply(copy, { type: 'step', dir: 's' }), null);
  assert.equal(copy.unstable, true, 'a refused action leaves it');
  assert.equal(Puzzle.hashState(copy), Puzzle.hashState(state));
  copy.unstable = false;
  assert.notEqual(Puzzle.hashState(copy), Puzzle.hashState(state), 'hashState covers it');
  assert.equal(find(Puzzle.apply(state, { type: 'step', dir: 'w' }), 'unstable'), undefined);
  assert.equal(state.unstable, false, 'off the plate the room rests again');
});

test('state.unstable: createState and reset report an entry state that cannot settle (the validator asks here)', () => {
  const bad = makeState(['#######', '#e.g.r#', '#@....#', '#######'], {
    legend: {
      'e': legendEntry({ type: 'emitter', dir: 'e' }),
      'g': legendEntry({ type: 'gate', group: 'A', invert: true }),
      'r': legendEntry({ type: 'receptor', group: 'A' }),
    },
  });
  assert.equal(bad.unstable, true, 'createState returns no events, so the field is the way to ask');
  Puzzle.reset(bad);
  assert.equal(bad.unstable, true);
  assert.equal(Puzzle.cloneState(bad).unstable, true);
  // A loop behind a plate, entered with the hero's spawn on the plate.
  const definition = room(LOOP_ROOM, Object.assign({}, LOOP_EXTRA));
  definition.spawns.onPlate = [2, 2];
  assert.equal(Puzzle.createState(definition).unstable, false);
  assert.equal(Puzzle.createState(definition, { spawn: 'onPlate' }).unstable, true);
});

test('property: after every mutator state.unstable says whether its events hold `unstable`', () => {
  const rooms = ROOMS.concat([[LOOP_ROOM, LOOP_EXTRA]]);
  let seenTrue = 0;
  for (let roomIndex = 0; roomIndex < rooms.length; roomIndex++) {
    const random = lcg(900 + roomIndex);
    const state = makeState(rooms[roomIndex][0], rooms[roomIndex][1], ALL);
    for (let k = 0; k < 300; k++) {
      const acts = Puzzle.actions(state);
      const events = Puzzle.apply(state, acts[Math.floor(random() * acts.length)]);
      assert.ok(events);
      const told = events.some((event) => event.type === 'unstable');
      assert.equal(state.unstable, told, 'room ' + roomIndex + ' step ' + k);
      if (told) seenTrue++;
      if (k % 50 === 49) {
        const tickEvents = Puzzle.tick(state, 0.4);
        assert.equal(
          state.unstable,
          tickEvents.some((event) => event.type === 'unstable'),
        );
      }
    }
  }
  assert.ok(seenTrue > 0, 'the loop room was caught at least once');
});

// ---------------------------------------------------------------- saved flags (5.3)

test('saved latch: a room built with the saved flag of a latched output starts unsolved with it open', () => {
  const rows = ['#########', '#@P.D.d.#', '#q......#', '#########'];
  const extra = {
    legend: {
      'D': legendEntry({ type: 'door', lock: 'group:A', latch: true }),
      'd': legendEntry({ type: 'door', lock: 'group:A' }),
      'q': legendEntry({ type: 'plate', group: 'B' }),
    },
    puzzle: goalOnly('group:B'),
  };
  // First visit: the latch is opened and the room is left unsolved.
  const first = makeState(rows, extra);
  const key = recordAt(first, 4, 1, 'door').key;
  assert.equal(key, 'zz_t.door.4.1');
  assert.equal(recordAt(first, 4, 1, 'door').open, false);
  Puzzle.movePlayer(first, 2, 1);
  Puzzle.movePlayer(first, 3, 1);
  assert.equal(recordAt(first, 4, 1, 'door').open0, true);
  assert.equal(first.solved, false);
  // Later visit: the kernel passes the room's saved flags (5.3).
  const later = makeState(rows, extra, { flags: { [key]: true } });
  const door = recordAt(later, 4, 1, 'door');
  assert.equal(door.open, true);
  assert.equal(door.open0, true);
  assert.equal(Puzzle.walkable(later, 4, 1), true);
  assert.equal(solid(later, 4, 1), false);
  assert.equal(later.solved, false, 'still unsolved');
  assert.equal(Puzzle.signal(later, 'A'), false, 'open from the save alone: its group is off');
  assert.equal(recordAt(later, 6, 1, 'door').open, false, 'the unlatched door of the same group is closed');
  assert.notEqual(Puzzle.hashState(later), Puzzle.hashState(makeState(rows, extra)), 'a start state of its own');
  // It is the state a reset on the first visit left, and reset keeps it.
  Puzzle.reset(first);
  assert.deepEqual(snap(later), snap(first));
  Puzzle.movePlayer(later, 5, 1);
  Puzzle.reset(later);
  assert.equal(door.open, true);
  assert.deepEqual(snap(later), snap(first));
  // The room is still solved from there.
  assert.ok(find(Puzzle.movePlayer(later, 1, 2), 'solved'));
  // Flags that are not a latch of this room change nothing.
  const other = makeState(rows, extra, {
    // [key] holds 'yes', not true, on purpose: only the value true counts
    flags: /** @type {Record<string, boolean>} */ (
      /** @type {unknown} */ ({ 'zz_t.door.6.1': true, 'zz_u.door.4.1': true, 'zz_t.plate.2.1': true, [key]: 'yes' })
    ),
  });
  assert.deepEqual(snap(other), snap(makeState(rows, extra)));
  // Saved latch and solved together.
  const both = makeState(rows, extra, { flags: { [key]: true }, solved: true });
  assert.equal(both.solved, true);
  assert.equal(recordAt(both, 4, 1, 'door').open, true);
});

test('saved latch: the keys a solver must try are the `key` of every latched or key-locked door (and permanent bramble)', () => {
  const rows = ['##########', '#@.D.K.%.#', '##########'];
  const extra = {
    legend: {
      'D': legendEntry({ type: 'door', lock: 'group:A', latch: true }),
      'K': legendEntry({ type: 'door', lock: 'key', id: 'vault' }),
      '%': legendEntry({ type: 'bramble', permanent: true }),
    },
  };
  const state = makeState(rows, extra);
  const keys = state.objects
    .filter(
      (object) =>
        (object.type === 'door' && (object.latch || object.lock === 'key')) ||
        (object.type === 'bramble' && object.permanent),
    )
    .map((object) => object.key);
  assert.deepEqual(keys, ['zz_t.door.3.1', 'zz_t.vault', 'zz_t.bramble.7.1']);
  for (const key of keys) {
    const flagged = makeState(rows, extra, { flags: { [key]: true } });
    const keyed = flagged.objects.find((record) => record.key === key);
    assert.ok(keyed);
    assert.equal(solid(flagged, keyed.x, keyed.y), false, key + ' starts open');
    assert.equal(
      flagged.objects.filter((record) => record.type !== 'reset' && !solid(flagged, record.x, record.y)).length,
      1,
      'and only that one',
    );
  }
});

// ---------------------------------------------------------------- events

test('events: every event carries a delay; what a push causes is delayed until the block arrives', () => {
  const state = makeState(['##########', '#@BiiiP.G#', '##########']);
  const events = Puzzle.tryPush(state, 2, 1, 'e');
  assert.deepEqual(names(events), ['block_move', 'plate', 'signal', 'gate']);
  const travel = 0.25 + 3 * (40 / 300);
  assert.equal(events[0].delay, 0);
  for (const event of events.slice(1)) assert.ok(Math.abs(event.delay - travel) < 1e-9, event.type);
  const after = Puzzle.movePlayer(state, 2, 1);
  for (const event of after) assert.equal(event.delay, 0);
  const all = [
    Puzzle.tick(state, 1),
    Puzzle.setExternal(state, 'enemies', true),
    Puzzle.reset(state),
    Puzzle.apply(state, { type: 'step', dir: 'e' }),
  ].flatMap((list) => {
    assert.ok(list, 'the step is legal');
    return list;
  });
  for (const event of all) assert.equal(typeof event.delay, 'number', event.type);
});

test('events: only the names of the 3.15 table are ever returned', () => {
  const known = [
    'block_move',
    'block_sink',
    'block_fall',
    'tile',
    'plate',
    'switch',
    'timer',
    'brazier',
    'brazier_wrong',
    'bramble',
    'mirror',
    'receptor',
    'rune',
    'emitter',
    'beams',
    'gate',
    'door',
    'signal',
    'reset',
    'solved',
    'unstable',
  ];
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const random = lcg(11);
  const seen = new Set();
  for (let k = 0; k < 4000; k++) {
    const acts = Puzzle.actions(state);
    const events = Puzzle.apply(state, acts[Math.floor(random() * acts.length)]);
    assert.ok(events);
    for (const event of events) {
      seen.add(event.type);
      assert.ok(known.includes(event.type), event.type);
      assert.equal(typeof event.delay, 'number');
    }
    if (state.solved) Object.assign(state, Puzzle.createState(room(KITCHEN, KITCHEN_EXTRA), ALL));
  }
  assert.ok(seen.size >= 10, 'the walk saw ' + [...seen].join(' '));
});

// ---------------------------------------------------------------- apply and actions (the solver's interface)

test('apply step: walks one tile and advances time by ACTION_TIME.step; null into a wall, a pit or a solid', () => {
  const state = makeState(['######', '#@.o.#', '#S####', '######']);
  const events = Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual(events, []);
  assert.deepEqual([state.player.x, state.player.y], [2, 1]);
  assert.equal(state.time, 0.25);
  const before = snap(state);
  assert.equal(Puzzle.apply(state, { type: 'step', dir: 'e' }), null, 'a pit');
  assert.equal(Puzzle.apply(state, { type: 'step', dir: 'n' }), null, 'a wall');
  Puzzle.apply(state, { type: 'step', dir: 'w' });
  assert.equal(Puzzle.apply(state, { type: 'step', dir: 's' }), null, 'a switch');
  assert.equal(Puzzle.apply(state, { type: 'step' }), null);
  assert.equal(Puzzle.apply(state, { type: 'step', dir: 'ne' }), null);
  Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual(
    Object.assign(snap(state), { time: 0 }),
    Object.assign(before, { time: 0 }),
    'an illegal action changes nothing',
  );
});

test('apply step: into a block pushes it instead, the player does not move, and it takes ACTION_TIME.push', () => {
  const state = makeState(['#######', '#@B.B##', '#######']);
  const events = Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual(names(events), ['block_move']);
  assert.deepEqual([state.player.x, state.player.y], [1, 1]);
  assert.deepEqual([state.objects[0].x, state.objects[0].y], [3, 1]);
  assert.equal(state.time, 0.55);
  Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual([state.player.x, state.player.y], [2, 1]);
  assert.equal(Puzzle.apply(state, { type: 'step', dir: 'e' }), null, 'two blocks against a wall do not move');
});

test('apply flip: only a mirror on one of the four neighboring tiles, not a fixed one', () => {
  const state = makeState(['#######', '#@M.M.#', '#m....#', '#######'], {
    legend: { 'm': legendEntry({ type: 'mirror', orient: '/', fixed: true }) },
  });
  assert.deepEqual(names(Puzzle.apply(state, { type: 'flip', x: 2, y: 1 })), ['mirror']);
  assert.equal(recordAt(state, 2, 1, 'mirror').orientation, '\\');
  assert.equal(state.time, 0.2);
  assert.equal(Puzzle.apply(state, { type: 'flip', x: 4, y: 1 }), null, 'too far');
  assert.equal(Puzzle.apply(state, { type: 'flip', x: 1, y: 2 }), null, 'fixed');
  assert.equal(Puzzle.apply(state, { type: 'flip', x: 1, y: 1 }), null);
  assert.equal(Puzzle.apply(state, { type: 'flip', x: 1.5, y: 1 }), null);
  assert.equal(Puzzle.apply(state, { type: 'flip' }), null);
  assert.deepEqual(
    Puzzle.actions(state).filter((action) => action.type === 'flip'),
    [{ type: 'flip', x: 2, y: 1 }],
  );
});

test('apply shoot: hits the first solid on a cardinal line; null when nothing there reacts', () => {
  const state = makeState(['########', '#S.@.BS#', '########']);
  assert.deepEqual(names(Puzzle.apply(state, { type: 'shoot', dir: 'w' })), ['switch']);
  assert.equal(state.time, 0.35);
  assert.equal(Puzzle.apply(state, { type: 'shoot', dir: 'e' }), null, 'the block stops the shot and does not react');
  assert.equal(Puzzle.apply(state, { type: 'shoot', dir: 'n' }), null, 'a wall');
  assert.equal(recordAt(state, 6, 1, 'switch').on, false);
  assert.deepEqual(
    Puzzle.actions(state).filter((action) => action.type === 'shoot'),
    [{ type: 'shoot', dir: 'w' }],
  );
});

test('apply wait: passes ACTION_TIME.wait while a timer runs; null when nothing is counting down', () => {
  const state = makeState(['#######', '#@.s.G#', '#######'], {
    legend: { s: legendEntry({ type: 'switch', group: 'A', mode: 'timed', time: 1 }) },
  });
  assert.equal(Puzzle.apply(state, { type: 'wait' }), null);
  assert.equal(
    Puzzle.actions(state).some((action) => action.type === 'wait'),
    false,
  );
  Puzzle.apply(state, { type: 'shoot', dir: 'e' });
  assert.ok(Math.abs(recordAt(state, 3, 1, 'switch').left - 0.65) < 1e-9, 'the shot itself took 0.35 s');
  assert.equal(
    Puzzle.actions(state).some((action) => action.type === 'wait'),
    true,
  );
  assert.deepEqual(Puzzle.apply(state, { type: 'wait' }), []);
  assert.deepEqual(Puzzle.apply(state, { type: 'wait' }), []);
  assert.deepEqual(names(Puzzle.apply(state, { type: 'wait' })), ['switch', 'signal', 'gate']);
  assert.equal(Puzzle.apply(state, { type: 'wait' }), null);
});

test('apply reset: returns to exactly the state createState made, at time 0', () => {
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const first = snap(state);
  for (const action of [
    { type: 'step', dir: 'e' },
    { type: 'step', dir: 'e' },
    { type: 'step', dir: 's' },
    { type: 'shoot', dir: 's' },
  ]) {
    Puzzle.apply(state, action);
  }
  assert.deepEqual(names(Puzzle.apply(state, { type: 'reset' })), ['reset']);
  assert.deepEqual(snap(state), first);
});

test('apply: a timed gate is a race the solver can reason about', () => {
  const state = makeState(['#########', '#s@..G.P#', '#########'], {
    legend: {
      's': legendEntry({ type: 'switch', group: 'T', mode: 'timed', time: 1 }),
      'G': legendEntry({ type: 'gate', group: 'T' }),
    },
    puzzle: goalOnly('group:A'),
  });
  const run = (/** @type {Action[]} */ list) => list.map((action) => Puzzle.apply(state, action) !== null);
  // shoot 0.35, then three steps of 0.25: the gate tile is entered at 0.85 s, inside the second.
  assert.deepEqual(
    run([
      { type: 'shoot', dir: 'w' },
      { type: 'step', dir: 'e' },
      { type: 'step', dir: 'e' },
      { type: 'step', dir: 'e' },
    ]),
    [true, true, true, true],
  );
  assert.deepEqual([state.player.x, state.player.y], [5, 1]);
  assert.equal(recordAt(state, 5, 1, 'gate').open, true, 'the time is up but the hero stands in the gate: it waits');
  run([{ type: 'step', dir: 'e' }]);
  assert.equal(recordAt(state, 5, 1, 'gate').open, false, 'and closes behind');
  run([{ type: 'step', dir: 'e' }]);
  assert.equal(state.solved, true);
  // One wasted step and the gate is shut again.
  Object.assign(
    state,
    makeState(['#########', '#s@..G.P#', '#########'], {
      legend: {
        's': legendEntry({ type: 'switch', group: 'T', mode: 'timed', time: 1 }),
        'G': legendEntry({ type: 'gate', group: 'T' }),
      },
    }),
  );
  assert.deepEqual(
    run([
      { type: 'shoot', dir: 'w' },
      { type: 'step', dir: 'e' },
      { type: 'step', dir: 'w' },
      { type: 'step', dir: 'e' },
      { type: 'step', dir: 'e' },
      { type: 'step', dir: 'e' },
    ]),
    [true, true, true, true, true, false],
  );
});

test('actions: lists steps, pushes, blinks, flips, shots, wait and reset in a fixed order', () => {
  const state = makeState(['#########', '#...S...#', '#.o.....#', '#.o@M...#', '#.o.B...#', '#########'], {}, ALL);
  assert.deepEqual(Puzzle.actions(state), [
    { type: 'step', dir: 'n' },
    { type: 'step', dir: 's' },
    { type: 'blink', dir: 'w' },
    { type: 'flip', x: 4, y: 3 },
    { type: 'shoot', dir: 'e' }, // with Prism: off the mirror, north onto the switch
    { type: 'reset' },
  ]);
  Puzzle.apply(state, { type: 'step', dir: 's' });
  assert.deepEqual(Puzzle.actions(state), [
    { type: 'step', dir: 'n' },
    { type: 'step', dir: 'e' },
    { type: 'blink', dir: 'w' },
    { type: 'reset' },
  ]);
  Puzzle.apply(state, { type: 'step', dir: 'n' });
  Puzzle.apply(state, { type: 'step', dir: 'n' });
  Puzzle.apply(state, { type: 'step', dir: 'e' });
  assert.deepEqual(
    Puzzle.actions(state).filter((action) => action.type === 'shoot'),
    [{ type: 'shoot', dir: 'n' }],
  );
  assert.ok(Object.isFrozen(Puzzle.actions(state)[0]), 'the shared action objects cannot be changed');
});

// Every action a caller could try from a state.
/** @type {(state: State) => Action[]} */
function candidates(state) {
  const out = [];
  for (const dir of ['n', 'e', 's', 'w']) {
    out.push({ type: 'step', dir }, { type: 'blink', dir }, { type: 'shoot', dir });
    out.push({ type: 'flip', x: state.player.x + DIRS[dir][0], y: state.player.y + DIRS[dir][1] });
  }
  out.push({ type: 'wait' }, { type: 'reset' });
  return out;
}

test('property: actions() is exactly the set of actions apply() accepts, and a refused action changes nothing', () => {
  const random = lcg(7);
  let state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  let checked = 0;
  for (let k = 0; k < 600; k++) {
    const legal = Puzzle.actions(state).map((action) => JSON.stringify(action));
    const before = snap(state);
    for (const action of candidates(state)) {
      const copy = Puzzle.cloneState(state);
      const events = Puzzle.apply(copy, action);
      assert.equal(events !== null, legal.includes(JSON.stringify(action)), JSON.stringify(action) + ' at step ' + k);
      if (events === null) assert.deepEqual(snap(copy), before);
      checked++;
    }
    assert.deepEqual(snap(state), before, 'applying to clones leaves the original alone');
    const acts = Puzzle.actions(state);
    Puzzle.apply(state, acts[Math.floor(random() * acts.length)]);
    if (state.solved) state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  }
  assert.ok(checked > 8000);
});

// ---------------------------------------------------------------- property tests

/** @type {[string[], Partial<RoomDefinition>][]} */
const ROOMS = [
  [KITCHEN, KITCHEN_EXTRA],
  [
    ['##############', '#@..B..~..P.G#', '#...B..~.....#', '#.R.B..o..P..#', '#......L.....#', '##############'],
    { puzzle: goalOnly('group:A') },
  ],
  [
    ['############', '#@iiii.B.P.#', '#.iBii.....#', '#.iiii..oo.#', '#.....R....#', '############'],
    { legend: { 'B': legendEntry({ type: 'block' }, 'ice') }, puzzle: goalOnly('group:A') },
  ],
  [
    ['###########', '#e..M....r#', '#...@.....#', '#a..W..S.q#', '#.........#', '#..s..G.g.#', '###########'],
    {
      legend: {
        'e': legendEntry({ type: 'emitter', dir: 'e' }),
        'a': legendEntry({ type: 'emitter', dir: 'e', group: 'A' }),
        'r': legendEntry({ type: 'receptor', group: 'R' }),
        'q': legendEntry({ type: 'receptor', group: 'Q' }),
        's': legendEntry({ type: 'switch', group: 'T', mode: 'timed', time: 1.5 }),
        'G': legendEntry({ type: 'gate', group: 'T' }),
        'g': legendEntry({ type: 'gate', group: 'R', invert: true }),
      },
      puzzle: goalOnly('group:Q&group:R'),
    },
  ],
  [
    ['#########', '#@uuu...#', '#.uuu.1.#', '#.uuu.2.#', '#.....3.#', '#.f.f.%.#', '#########'],
    {
      legend: {
        'u': legendEntry({ type: 'rune', group: 'U' }),
        1: legendEntry({ type: 'brazier', group: 'O', order: 1 }),
        2: legendEntry({ type: 'brazier', group: 'O', order: 2 }),
        3: legendEntry({ type: 'brazier', group: 'O', order: 3 }),
        'f': legendEntry({ type: 'brazier', group: 'F', timed: 1.2 }),
      },
      puzzle: goalOnly('group:U'),
    },
  ],
];

test('property: after reset the state equals the initial state, from anywhere a random walk gets to', () => {
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    for (let seed = 1; seed <= 6; seed++) {
      const random = lcg(seed * 97 + roomIndex);
      const state = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
      const first = snap(state),
        hashBefore = Puzzle.hashState(state);
      for (let k = 0; k < 250 && !state.solved; k++) {
        const acts = Puzzle.actions(state).filter((action) => action.type !== 'reset');
        if (!acts.length) break;
        Puzzle.apply(state, acts[Math.floor(random() * acts.length)]);
        if (k % 40 === 39 && !state.solved) {
          Puzzle.reset(state);
          assert.deepEqual(snap(state), first, 'room ' + roomIndex + ' seed ' + seed + ' step ' + k);
          assert.equal(Puzzle.hashState(state), hashBefore);
        }
      }
      if (!state.solved) {
        Puzzle.apply(state, { type: 'reset' });
        assert.deepEqual(snap(state), first);
      }
    }
  }
});

// The save of a room, as the kernel would hand it back on the next entry (5.3).
/** @type {(state: State) => StateOptions} */
function entryOptions(state) {
  /** @type {Record<string, boolean>} */
  const flags = {};
  for (const object of state.objects) {
    if ((object.type === 'door' && object.open0) || (object.type === 'bramble' && object.burned0)) {
      flags[object.key] = true;
    }
  }
  return {
    relics: Object.assign({}, state.relics),
    external: Object.assign({}, state.external),
    solved: state.solved,
    flags,
  };
}

test('property: in a solved room no action sequence clears solved, and reset always equals a fresh entry into the solved room', () => {
  let resets = 0;
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    for (let seed = 1; seed <= 4; seed++) {
      const random = lcg(seed * 131 + roomIndex);
      const state = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], Object.assign({ solved: true }, ALL));
      assert.equal(state.solved, true);
      for (let k = 0; k < 200; k++) {
        const acts = Puzzle.actions(state);
        assert.ok(
          acts.some((action) => action.type === 'reset'),
          'reset is always offered',
        );
        const action = acts[Math.floor(random() * acts.length)];
        assert.notEqual(Puzzle.apply(state, action), null);
        assert.equal(state.solved, true, 'room ' + roomIndex + ' seed ' + seed + ' step ' + k);
        if (action.type === 'reset' || k % 25 === 24) {
          if (action.type !== 'reset') Puzzle.reset(state);
          resets++;
          const fresh = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], entryOptions(state));
          assert.deepEqual(snap(state), snap(fresh), 'room ' + roomIndex + ' seed ' + seed + ' step ' + k);
          assert.equal(Puzzle.hashState(state), Puzzle.hashState(fresh));
        }
      }
    }
  }
  assert.ok(resets > 50);
});

test('property: a room solved in play, then reset, equals a fresh entry into the solved room', () => {
  // A plain search finds the solving state of each small room that has a goal.
  let solvedRooms = 0;
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    const start = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
    if (start.goal.length === 0) continue;
    const seen = new Set([Puzzle.hashState(start)]);
    let frontier = [start],
      found = null;
    for (let nodes = 0; frontier.length && !found && nodes < 60000;) {
      const next = [];
      for (const state of frontier) {
        for (const action of Puzzle.actions(state)) {
          if (action.type === 'reset') continue;
          const copy = Puzzle.cloneState(state);
          Puzzle.apply(copy, action);
          nodes++;
          if (copy.solved) {
            found = copy;
            break;
          }
          const hash = Puzzle.hashState(copy);
          if (!seen.has(hash)) {
            seen.add(hash);
            next.push(copy);
          }
        }
        if (found) break;
      }
      frontier = next;
    }
    if (!found) continue;
    solvedRooms++;
    Puzzle.reset(found);
    assert.equal(found.solved, true);
    const fresh = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], entryOptions(found));
    assert.deepEqual(snap(found), snap(fresh), 'room ' + roomIndex);
  }
  assert.ok(solvedRooms >= 1, 'at least one of the property rooms is solved by the search');
});

test('property: the same actions from the same state give the same state and the same events, every time', () => {
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    const random = lcg(500 + roomIndex);
    const first = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL),
      second = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
    assert.deepEqual(snap(first), snap(second));
    for (let k = 0; k < 300; k++) {
      const acts = Puzzle.actions(first);
      assert.deepEqual(Puzzle.actions(second), acts);
      const act = acts[Math.floor(random() * acts.length)];
      const copy = Puzzle.cloneState(first);
      const firstEvents = Puzzle.apply(first, act),
        secondEvents = Puzzle.apply(second, act),
        copyEvents = Puzzle.apply(copy, act);
      assert.deepEqual(firstEvents, secondEvents);
      assert.deepEqual(firstEvents, copyEvents);
      assert.equal(Puzzle.hashState(first), Puzzle.hashState(second));
      if (k % 25 === 0) {
        assert.deepEqual(snap(first), snap(second));
        assert.deepEqual(snap(first), snap(copy));
      }
    }
  }
});

test('property: no sequence of actions, legal or not, can throw, and the state stays well formed', () => {
  // Actions the type forbids, as a broken caller could make them.
  const junk = /** @type {Action[]} */ (
    /** @type {unknown} */ ([
      null,
      undefined,
      0,
      'step',
      [],
      {},
      { type: 'step' },
      { type: 'step', dir: 'x' },
      { type: 'step', dir: 5 },
      { type: 'blink', dir: null },
      { type: 'flip' },
      { type: 'flip', x: 1e12, y: -3 },
      { type: 'flip', x: NaN, y: Infinity },
      { type: 'shoot', dir: {} },
      { type: 'shoot' },
      { type: 'nope' },
      { type: null },
      { type: 'reset', dir: 'n' },
    ])
  );
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    const random = lcg(900 + roomIndex);
    let state = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
    for (let k = 0; k < 1500; k++) {
      const pick = random();
      let act;
      if (pick < 0.25) act = junk[Math.floor(random() * junk.length)];
      else if (pick < 0.5) {
        const options = candidates(state);
        act = options[Math.floor(random() * options.length)];
      } else {
        const acts = Puzzle.actions(state);
        act = acts[Math.floor(random() * acts.length)];
      }
      assert.doesNotThrow(() => Puzzle.apply(state, act));
      if (k % 50 === 0) {
        // Every solid object is where solidAt says, the hero is on a walkable tile, numbers are finite.
        for (let idx = 0; idx < state.solidAt.length; idx++) {
          const solidIndex = state.solidAt[idx];
          if (solidIndex >= 0) {
            const object = state.objects[solidIndex];
            assert.equal(object.y * state.width + object.x, idx);
          }
        }
        for (const object of state.objects) {
          if (object.type === 'block' && !object.gone) {
            assert.equal(state.solidAt[object.y * state.width + object.x], object.index);
          }
        }
        assert.ok(
          Puzzle.TILE_WALK[tileAt(state, state.player.x, state.player.y)],
          'hero on ' + Puzzle.TILE_NAMES[tileAt(state, state.player.x, state.player.y)],
        );
        assert.ok(state.solidAt[state.player.y * state.width + state.player.x] < 0, 'hero inside a solid');
        assert.ok(Number.isFinite(state.time));
        for (const object of state.objects) {
          if ('left' in object) assert.ok(Number.isFinite(object.left) && object.left >= 0);
        }
      }
      if (state.solved && random() < 0.1) state = makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
    }
  }
});

test('property: the other mutators and the queries never throw on bad arguments', () => {
  const bad = [undefined, null, NaN, Infinity, -1, 1e12, 2.5, 'e', '', {}, [], true, () => 1];
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const random = lcg(3);
  /**
   * A bad value or a whole number from -1 to 16, typed as the argument it fills, which it often is not.
   * @template T
   * @returns {T} the value
   */
  function any() {
    return /** @type {T} */ (random() < 0.5 ? bad[Math.floor(random() * bad.length)] : Math.floor(random() * 18) - 1);
  }
  /**
   * A direction letter, or now and then a bad value.
   * @returns {string} the value
   */
  function dir() {
    return random() < 0.7 ? 'nesw'[Math.floor(random() * 4)] : any();
  }
  for (let k = 0; k < 3000; k++) {
    assert.doesNotThrow(() => {
      switch (Math.floor(random() * 18)) {
        case 0:
          Puzzle.movePlayer(state, any(), any());
          break;
        case 1:
          Puzzle.placePlayer(state, any(), any());
          break;
        case 2:
          Puzzle.tryPush(state, any(), any(), dir(), random() < 0.3 ? any() : undefined);
          break;
        case 3:
          Puzzle.flipMirror(state, any(), any());
          break;
        case 4:
          Puzzle.shotHit(
            state,
            any(),
            any(),
            random() < 0.2 ? any() : { dir: dir(), kindle: random() < 0.5, prism: random() < 0.5 },
          );
          break;
        case 5:
          Puzzle.tick(state, random() < 0.5 ? any() : random());
          break;
        case 6:
          Puzzle.setExternal(state, random() < 0.5 ? any() : 'enemies', any());
          break;
        case 7:
          Puzzle.setStatic(state, any(), any(), any());
          break;
        case 8:
          Puzzle.setRelics(state, random() < 0.5 ? any() : { kindle: any(), windstep: true, prism: true });
          break;
        case 9:
          Puzzle.signal(state, any());
          break;
        case 10:
          Puzzle.walkable(state, any(), any());
          break;
        case 11:
          Puzzle.canPush(state, any(), any(), dir(), undefined);
          break;
        case 12:
          Puzzle.slideDest(state, any(), any(), dir());
          break;
        case 13:
          Puzzle.blinkDest(state, any(), any(), dir());
          break;
        case 14:
          Puzzle.traceShot(state, any(), any(), dir(), any());
          break;
        case 15:
          Puzzle.traceBeam(state, any());
          break;
        case 16:
          Puzzle.reset(state);
          break;
        default:
          Puzzle.actions(state);
          Puzzle.hashState(state);
          Puzzle.apply(state, { type: 'step', dir: dir() });
      }
    });
  }
  assert.ok(Number.isFinite(state.time));
  assert.ok(Number.isInteger(state.player.x) && Number.isInteger(state.player.y));
});

// ---------------------------------------------------------------- cloneState and hashState

test('cloneState: equal in every field, and nothing done to the copy shows in the original', () => {
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  Puzzle.apply(state, { type: 'step', dir: 's' });
  Puzzle.setExternal(state, 'enemies', true);
  const copy = Puzzle.cloneState(state);
  assert.deepEqual(snap(copy), snap(state));
  assert.deepEqual(Object.keys(copy), Object.keys(state));
  assert.equal(Puzzle.hashState(copy), Puzzle.hashState(state));
  assert.equal(Object.getPrototypeOf(copy.external), null);
  for (const field of /** @type {const} */ (['objects', 'signals', 'external', 'player', 'relics'])) {
    assert.notEqual(copy[field], state[field], field);
  }
  copy.objects.forEach((object, i) => assert.notEqual(object, state.objects[i]));
  const before = snap(state);
  for (let k = 0; k < 60; k++) {
    const acts = Puzzle.actions(copy);
    Puzzle.apply(copy, acts[(k * 7) % acts.length]);
  }
  Puzzle.tryPush(copy, 3, 1, 'e');
  Puzzle.tryPush(copy, 3, 2, 'e');
  Puzzle.tryPush(copy, 4, 2, 'e');
  Puzzle.shotHit(copy, 13, 3, { dir: 's', kindle: true });
  Puzzle.flipMirror(copy, 4, 4);
  Puzzle.setExternal(copy, 'flag:x', true);
  Puzzle.setRelics(copy, {});
  Puzzle.tick(copy, 3);
  assert.notDeepEqual(snap(copy), before);
  assert.deepEqual(snap(state), before, 'changing the copy leaves the original alone');
  assert.deepEqual(snap(Puzzle.cloneState(Puzzle.cloneState(state))), before);
});

test('cloneState: nothing done to the original shows in the copy, and reset on either side is its own', () => {
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const first = snap(state);
  const copy = Puzzle.cloneState(state);
  Puzzle.tryPush(state, 3, 2, 'e');
  Puzzle.tryPush(state, 4, 2, 'e'); // sinks a block: a tile changes
  Puzzle.shotHit(state, 13, 3, { dir: 's', kindle: true });
  Puzzle.shotHit(state, 1, 3, { dir: 's' });
  assert.deepEqual(snap(copy), first);
  const resetCopy = Puzzle.cloneState(state),
    midway = snap(state);
  Puzzle.reset(resetCopy);
  assert.deepEqual(snap(resetCopy), first);
  assert.deepEqual(snap(state), midway, 'resetting a copy does not reset the original');
  Puzzle.reset(state);
  assert.deepEqual(snap(state), first);
  assert.deepEqual(snap(copy), first);
});

test('cloneState: a state that was never cloned keeps its arrays, so the running game may hold on to them', () => {
  const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const tiles = state.tiles,
    solidAt = state.solidAt;
  Puzzle.tryPush(state, 3, 2, 'e');
  Puzzle.tryPush(state, 4, 2, 'e');
  Puzzle.tryPush(state, 3, 1, 'e');
  Puzzle.shotHit(state, 13, 3, { dir: 's', kindle: true });
  Puzzle.reset(state);
  assert.equal(state.tiles, tiles);
  assert.equal(state.solidAt, solidAt);
});

test('property: a tree of clones stays consistent: every branch equals a fresh replay of its own actions', () => {
  for (let roomIndex = 0; roomIndex < ROOMS.length; roomIndex++) {
    const random = lcg(4000 + roomIndex);
    const fresh = () => makeState(ROOMS[roomIndex][0], ROOMS[roomIndex][1], ALL);
    // Each entry: a live state and the action list that made it. Clones branch off live states and all keep moving.
    /** @type {{ state: State, list: Action[] }[]} */
    const pool = [{ state: fresh(), list: [] }];
    for (let k = 0; k < 400; k++) {
      const entry = pool[Math.floor(random() * pool.length)];
      if (random() < 0.3 && pool.length < 12) {
        pool.push({ state: Puzzle.cloneState(entry.state), list: entry.list.slice() });
      }
      const acts = Puzzle.actions(entry.state);
      const action = acts[Math.floor(random() * acts.length)];
      Puzzle.apply(entry.state, action);
      entry.list.push(action);
      if (entry.state.solved) {
        entry.state = fresh();
        entry.list = [];
      }
    }
    for (const entry of pool) {
      const replay = fresh();
      for (const action of entry.list) assert.notEqual(Puzzle.apply(replay, action), null);
      assert.deepEqual(snap(entry.state), snap(replay), 'room ' + roomIndex);
    }
  }
});

test('hashState: the first two characters are the hero tile and nothing else (the solver keys on the rest)', () => {
  const state = makeState(['#######', '#@BP.G#', '#.....#', '#######'], { puzzle: goalOnly('group:A') });
  const hash = Puzzle.hashState(state);
  assert.deepEqual([hash.charCodeAt(0) - 32, hash.charCodeAt(1) - 32], [1, 1]);
  Puzzle.movePlayer(state, 1, 2);
  const movedHash = Puzzle.hashState(state);
  assert.deepEqual([movedHash.charCodeAt(0) - 32, movedHash.charCodeAt(1) - 32], [1, 2]);
  assert.equal(movedHash.slice(2), hash.slice(2));
});

test('hashState: equal play states hash equal, whatever road led to them', () => {
  const first = makeState(KITCHEN, KITCHEN_EXTRA, ALL),
    second = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  for (const act of [
    { type: 'step', dir: 's' },
    { type: 'step', dir: 'e' },
    { type: 'step', dir: 'n' },
  ]) {
    Puzzle.apply(first, act);
  }
  for (const act of [
    { type: 'step', dir: 'e' },
    { type: 'step', dir: 'w' },
    { type: 'step', dir: 'e' },
    { type: 'step', dir: 's' },
    { type: 'step', dir: 'n' },
  ]) {
    Puzzle.apply(second, act);
  }
  assert.deepEqual([first.player.x, first.player.y], [second.player.x, second.player.y]);
  assert.notEqual(first.time, second.time);
  assert.equal(typeof Puzzle.hashState(first), 'string');
  assert.equal(Puzzle.hashState(first), Puzzle.hashState(second), 'elapsed time alone does not make two states differ');
});

test('hashState: two blocks that have swapped places are the same play state', () => {
  const rows = ['#######', '#.B.B.#', '#@....#', '#######'];
  const first = makeState(rows),
    second = makeState(rows);
  const [firstLeft, firstRight] = ofType(first, 'block'),
    [secondLeft, secondRight] = ofType(second, 'block');
  Puzzle.tryPush(first, 2, 1, 's');
  Puzzle.tryPush(first, 4, 1, 'w');
  Puzzle.tryPush(first, 3, 1, 'w');
  Puzzle.tryPush(second, 4, 1, 's');
  Puzzle.tryPush(second, 4, 2, 'w');
  Puzzle.tryPush(second, 3, 2, 'w');
  // The same two tiles hold a stone in both, but not the same stone.
  assert.deepEqual(
    [
      [firstLeft.x, firstLeft.y],
      [firstRight.x, firstRight.y],
    ],
    [
      [2, 2],
      [2, 1],
    ],
  );
  assert.deepEqual(
    [
      [secondLeft.x, secondLeft.y],
      [secondRight.x, secondRight.y],
    ],
    [
      [2, 1],
      [2, 2],
    ],
  );
  assert.equal(Puzzle.hashState(first), Puzzle.hashState(second));
  Puzzle.tryPush(second, 2, 1, 'e');
  assert.notEqual(Puzzle.hashState(first), Puzzle.hashState(second));
});

test('hashState: every kind of difference in play state changes the hash', () => {
  const base = () => makeState(KITCHEN, KITCHEN_EXTRA, ALL);
  const baseHash = Puzzle.hashState(base());
  /** @type {Record<string, (state: State) => unknown>} */
  const changes = {
    'the hero moved': (state) => Puzzle.movePlayer(state, 2, 1),
    'a block moved': (state) => Puzzle.tryPush(state, 10, 5, 'e'),
    'a toggle switch flipped': (state) => Puzzle.shotHit(state, 1, 3, { dir: 's' }),
    'a timed switch is on': (state) => Puzzle.shotHit(state, 3, 3, { dir: 's' }),
    'a brazier is lit': (state) => Puzzle.shotHit(state, 7, 3, { dir: 's', kindle: true }),
    'a timed brazier is lit': (state) => Puzzle.shotHit(state, 11, 3, { dir: 's', kindle: true }),
    'a bramble burned': (state) => Puzzle.shotHit(state, 13, 3, { dir: 's', kindle: true }),
    'a mirror flipped': (state) => Puzzle.flipMirror(state, 4, 4),
    'a rune toggled': (state) => {
      Puzzle.movePlayer(state, 13, 5);
      Puzzle.movePlayer(state, 13, 4);
      Puzzle.placePlayer(state, 1, 1);
    },
    'a relic changed': (state) => Puzzle.setRelics(state, { kindle: true, windstep: true }),
    'a runtime input changed': (state) => Puzzle.setExternal(state, 'enemies', true),
  };
  const seen = new Set([baseHash]);
  for (const [what, change] of Object.entries(changes)) {
    const state = base();
    change(state);
    const hash = Puzzle.hashState(state);
    assert.ok(!seen.has(hash), what);
    seen.add(hash);
  }
  // A sunk block is not the same as a block standing somewhere else, and a timer further along is not the same timer.
  const pushedTwice = base(),
    pushedOnce = base();
  Puzzle.tryPush(pushedTwice, 3, 2, 'e');
  Puzzle.tryPush(pushedTwice, 4, 2, 'e');
  Puzzle.tryPush(pushedOnce, 3, 2, 'e');
  assert.notEqual(Puzzle.hashState(pushedTwice), Puzzle.hashState(pushedOnce));
  const shortTimer = base(),
    longTimer = base();
  Puzzle.shotHit(shortTimer, 3, 3, { dir: 's' });
  Puzzle.shotHit(longTimer, 3, 3, { dir: 's' });
  Puzzle.tick(shortTimer, 0.25);
  Puzzle.tick(longTimer, 1);
  assert.notEqual(Puzzle.hashState(shortTimer), Puzzle.hashState(longTimer));
});

test('hashState: timers are rounded to 0.25 s', () => {
  const base = () => {
    const state = makeState(KITCHEN, KITCHEN_EXTRA, ALL);
    Puzzle.shotHit(state, 3, 3, { dir: 's' });
    return state;
  };
  const tickedHalf = base(),
    tickedLittleMore = base(),
    tickedFurther = base();
  Puzzle.tick(tickedHalf, 0.5);
  Puzzle.tick(tickedLittleMore, 0.55);
  Puzzle.tick(tickedFurther, 0.75);
  assert.equal(Puzzle.hashState(tickedHalf), Puzzle.hashState(tickedLittleMore));
  assert.notEqual(Puzzle.hashState(tickedHalf), Puzzle.hashState(tickedFurther));
});

// ---------------------------------------------------------------- a whole room, start to finish

test('a small Sokoban room is solved by a breadth-first search over apply, hashState and cloneState', () => {
  // The way a solver uses the module. Two stones, two plates across water, a gate.
  const definition = room(
    ['##########', '#@.......#', '#..B.~.P.#', '#..B.~.P.#', '#.R......#', '####G#####', '####.#####', '##########'],
    { puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'zz_t.solved' } },
  );
  const start = Puzzle.createState(definition);
  /** @type {Map<string, { from: string, action: Action } | null>} the state hash each hash came from, and the action */
  const seen = new Map([[Puzzle.hashState(start), null]]);
  let frontier = [start],
    found = /** @type {string | null} */ (null),
    nodes = 0;
  while (frontier.length && !found) {
    const next = [];
    for (const state of frontier) {
      for (const action of Puzzle.actions(state)) {
        if (action.type === 'reset') continue;
        const copy = Puzzle.cloneState(state);
        if (Puzzle.apply(copy, action) === null) continue;
        nodes++;
        const hash = Puzzle.hashState(copy);
        if (seen.has(hash)) continue;
        seen.set(hash, { from: Puzzle.hashState(state), action });
        if (copy.solved) {
          found = hash;
          break;
        }
        next.push(copy);
      }
      if (found) break;
    }
    frontier = next;
  }
  assert.ok(found, 'no solution found after ' + nodes + ' nodes');
  const path = [];
  for (let link = seen.get(found); link; link = seen.get(link.from)) path.unshift(link.action);
  // Replay the action list on a fresh state: this is what tests/solutions and __LF.bot.solve do.
  const replay = Puzzle.createState(definition);
  for (const action of path) assert.notEqual(Puzzle.apply(replay, action), null);
  assert.equal(replay.solved, true);
  assert.equal(Puzzle.signal(replay, 'A'), true);
  assert.equal(replay.objects.find((object) => object.type === 'gate')?.open, true);
  assert.ok(
    path.filter((action) => action.type === 'step').length === path.length,
    'a pure walking and pushing solution',
  );
});

// ---------------------------------------------------------------- calls of the running game (not player actions)

test('setTileAt: a tile changes while the room runs; reset and a fresh entry put it back; the solver never sees it', () => {
  const definition = room(['#######', '#@....#', '#.....#', '#######']);
  const state = Puzzle.createState(definition);
  const fresh = snap(state);
  assert.deepEqual(Puzzle.setTileAt(state, 3, 1, Puzzle.Tile.FLOOR), [], 'no change, no events');
  // The last row's x is a string, which the type forbids.
  for (const bad of /** @type {[number, number, number][]} */ ([
    [-1, 1, 4],
    [3, 9, 4],
    [3, 1, 99],
    [3, 1, -1],
    [3, 1, 1.5],
    ['3', 1, 4],
  ])) {
    assert.deepEqual(Puzzle.setTileAt(state, bad[0], bad[1], bad[2]), [], 'refused: ' + bad);
  }
  assert.deepEqual(snap(state), fresh, 'a refused call changes nothing');
  const events = Puzzle.setTileAt(state, 3, 1, Puzzle.Tile.PIT);
  assert.deepEqual(events, [{ type: 'tile', x: 3, y: 1, tile: Puzzle.Tile.PIT, delay: 0 }]);
  assert.equal(tileAt(state, 3, 1), Puzzle.Tile.PIT);
  assert.equal(Puzzle.walkable(state, 3, 1), false);
  assert.equal(state.tiles0[1 * state.width + 3], Puzzle.Tile.FLOOR, 'the entry layout is untouched');
  assert.equal(
    Puzzle.actions(state).some((action) => action.type === 'tile' || action.type === 'douse'),
    false,
    'not something the player (or the solver) can do',
  );
  // a copy made before the change keeps its own tiles, and a change to the copy does not reach the original
  const copy = Puzzle.cloneState(state);
  Puzzle.setTileAt(copy, 4, 1, Puzzle.Tile.LAVA);
  assert.equal(tileAt(copy, 4, 1), Puzzle.Tile.LAVA);
  assert.equal(tileAt(state, 4, 1), Puzzle.Tile.FLOOR);
  Puzzle.setTileAt(state, 2, 2, Puzzle.Tile.LAVA);
  assert.equal(tileAt(copy, 2, 2), Puzzle.Tile.FLOOR);
  // reset puts every changed tile back and says so
  const back = Puzzle.reset(state);
  assert.deepEqual(
    back.filter((event) => event.type === 'tile').map((event) => [event.x, event.y, event.tile]),
    [
      [3, 1, Puzzle.Tile.FLOOR],
      [2, 2, Puzzle.Tile.FLOOR],
    ],
  );
  assert.deepEqual(snap(state), fresh, 'after reset the state is the entry state');
  assert.deepEqual(snap(Puzzle.createState(definition)), fresh);
});

test('setTileAt: a beam follows the change (a wall lets it through when it becomes floor)', () => {
  const state = makeState(['########', '#@.....#', '#E.#.RG#', '########'], {
    legend: { 'E': legendEntry({ type: 'emitter', dir: 'e' }), 'R': legendEntry({ type: 'receptor', group: 'A' }) },
  });
  assert.equal(Puzzle.signal(state, 'A'), false, 'the wall stops the beam');
  const events = Puzzle.setTileAt(state, 3, 2, Puzzle.Tile.FLOOR);
  assert.equal(names(events)[0], 'tile');
  assert.equal(Puzzle.signal(state, 'A'), true, 'the beam reaches the receptor');
  assert.ok(find(events, 'gate'), 'and the gate hears of it in the same call');
  Puzzle.setTileAt(state, 3, 2, Puzzle.Tile.WALL);
  assert.equal(Puzzle.signal(state, 'A'), false);
});

test('douseGroup: every lit brazier of one group goes out and nothing else is touched', () => {
  const legend = {
    'F': legendEntry({ type: 'brazier', group: 'A' }),
    'f': legendEntry({ type: 'brazier', group: 'B' }),
    'g': legendEntry({ type: 'gate', group: 'B' }),
    'S': legendEntry({ type: 'switch', group: 'C', mode: 'toggle' }),
  };
  const state = makeState(['##########', '#@F.F.f.G#', '#..B..S.g#', '##########'], { legend }, KINDLE);
  assert.deepEqual(Puzzle.douseGroup(state, 'A'), [], 'nothing lit, no events');
  Puzzle.shotHit(state, 2, 1, { dir: 'e', kindle: true });
  Puzzle.shotHit(state, 4, 1, { dir: 'e', kindle: true });
  Puzzle.shotHit(state, 6, 1, { dir: 'e', kindle: true });
  Puzzle.shotHit(state, 6, 2, { dir: 'e', kindle: false });
  Puzzle.tryPush(state, 3, 2, 'e');
  assert.deepEqual(
    [Puzzle.signal(state, 'A'), Puzzle.signal(state, 'B'), Puzzle.signal(state, 'C')],
    [true, true, true],
  );
  const block = Object.assign({}, ofType(state, 'block')[0]),
    player = Object.assign({}, state.player);
  const events = Puzzle.douseGroup(state, 'A');
  assert.deepEqual(
    events.filter((event) => event.type === 'brazier').map((event) => [event.index, event.lit]),
    ofType(state, 'brazier')
      .filter((brazier) => brazier.group === 'A')
      .map((brazier) => [brazier.index, false]),
  );
  assert.ok(
    events.some((event) => event.type === 'signal' && event.group === 'A' && event.on === false) &&
      events.some((event) => event.type === 'gate' && event.open === false),
    'the signal and its gate follow: ' + names(events),
  );
  assert.deepEqual(
    [Puzzle.signal(state, 'A'), Puzzle.signal(state, 'B'), Puzzle.signal(state, 'C')],
    [false, true, true],
    'the other groups stay as they were',
  );
  assert.deepEqual(
    ofType(state, 'brazier').map((brazier) => brazier.lit),
    [false, false, true],
  );
  assert.deepEqual(Object.assign({}, ofType(state, 'block')[0]), block, 'the block stays where it was pushed');
  assert.deepEqual(Object.assign({}, state.player), player);
  assert.deepEqual(Puzzle.douseGroup(state, 'A'), [], 'a second call has nothing to put out');
  // Groups the type forbids among them, as an untyped caller could pass them.
  for (const bad of /** @type {string[]} */ (['', null, 7, undefined, 'nope'])) {
    assert.deepEqual(Puzzle.douseGroup(state, bad), []);
  }
});

test('douseGroup: a timed brazier loses its timer; a solved room stays solved', () => {
  const state = makeState(
    ['#######', '#@.F.G#', '#######'],
    {
      legend: { 'F': legendEntry({ type: 'brazier', group: 'A', timed: 6 }) },
      puzzle: { kind: 'braziers', goal: 'group:A', solvedFlag: 'zz_t.solved', relics: ['kindle'] },
    },
    KINDLE,
  );
  Puzzle.shotHit(state, 3, 1, { dir: 'e', kindle: true });
  assert.equal(state.solved, true);
  const brazier = recordAt(state, 3, 1, 'brazier');
  assert.ok(brazier.lit && brazier.left > 0);
  Puzzle.douseGroup(state, 'A');
  assert.deepEqual([brazier.lit, brazier.left, state.solved], [false, 0, true]);
  assert.equal(Puzzle.signal(state, 'A'), true, 'the goal group of a solved room still reads on');
});
