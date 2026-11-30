import * as mirror from '../public/games/mirror.js';
import * as flood from '../public/games/flood.js';
import * as relay from '../public/games/switch.js';

import * as crate from '../public/games/crate.js';
import * as echo from '../public/games/echo.js';
import * as voxel from '../public/games/voxel.js';
import * as mosaic from '../public/games/mosaic.js';
import {extraGames} from '../public/extra-views.js';
import {campaign as snapshot} from '../public/campaign.js';
import {neighbors, popcount} from '../public/games/common.js';

function test(name, run) {
  const start = Date.now();
  run();
  console.log(`PASS ${name} (${Date.now() - start} ms)`);
}

const assert = {
  ok(value, message = 'Expected truthy value') { if (!value) throw new Error(message); },
  equal(actual, expected) { this.ok(Object.is(actual, expected), `Expected ${expected}, got ${actual}`); },
  deepEqual(actual, expected) { this.equal(JSON.stringify(actual), JSON.stringify(expected)); }
};

const games = [
  ['mirror', mirror, [[1, 3], [3, 6], [5, 9]], 120],
  ['flood', flood, [[2, 3], [4, 5], [5, 7]], 120],
  ['relay', relay, [[2, 2], [3, 4], [5, 6]], 120],
  ['crate', crate, [[4, 6], [7, 9], [10, 14]], 25],
  ['echo', echo, [[3, 5], [6, 8], [9, 13]], 25],
  ['voxel', voxel, [[1, 2], [3, 4], [5, 6]], 25],
  ['mosaic', mosaic, [[5, 8], [10, 16], [14, 22]], 25]
];

function verify(engine, level, state, expected) {
  const solution = engine.solve(level, state);
  assert.ok(solution, 'solution exists');
  if (expected !== undefined) assert.equal(solution.length, expected);
  for (let i = 0; i < solution.length; i++) {
    assert.ok(!engine.won(level, state));
    assert.ok(engine.actions(level, state).some(a => (a.type === 'swap' && solution[i].type === 'swap' && a.i === solution[i].j && a.j === solution[i].i) || JSON.stringify(a) === JSON.stringify(solution[i])));
    state = engine.reduce(level, state, solution[i]);
  }
  assert.ok(engine.won(level, state));
  assert.deepEqual(engine.solve(level, state), []);
}

for (const [name, engine, bands, samples] of games) {
  test(`${name}: campaign, deterministic generation, and solution replay`, () => {
    const campaign = engine.levels();
    assert.equal(campaign.length, 9);
    assert.deepEqual(campaign, snapshot[name]);
    const layouts = new Set(campaign.map(({seed, difficulty, par, id, title, ...layout}) => JSON.stringify(layout)));
    assert.equal(layouts.size, 9);
    for (const level of campaign) {
      verify(engine, level, level.initial, level.par);
      if (name === 'mirror') {
        assert.equal(level.target, null);
        assert.ok(level.sensors.length >= 1 + level.difficulty);
      }
      if (name === 'crate') assert.equal(level.initial.rescued, false);
      if (name === 'voxel') {
        assert.equal(level.targets.length, 2);
        assert.ok(level.capacity > 0 && level.capacity <= 6);
        assert.ok(popcount(level.initial) >= 1 + level.difficulty);
      }
      if (name === 'echo') {
        const entrances = neighbors(level.exit, level.n);
        assert.equal(level.gates.length, 1);
        assert.ok(entrances.includes(level.gates[0]));
        assert.ok(entrances.every(i => i === level.gates[0] || level.walls.includes(i)));
      }
      if (extraGames[name]) assert.ok(extraGames[name].draw(level, level.initial, false, null, null).includes('class='));
    }
    for (const [tier, [min, max]] of bands.entries()) {
      for (let sample = 0; sample < samples; sample++) {
        const seed = Math.imul(sample, 0x9e3779b1) >>> 0;
        const level = engine.generate(seed, tier);
        assert.ok(level.par >= min && level.par <= max);
        assert.deepEqual(engine.generate(seed, tier), level);
        verify(engine, level, level.initial, level.par);
        const [action] = engine.actions(level, level.initial);
        const advanced = engine.reduce(level, level.initial, action);
        if (!['echo', 'voxel'].includes(name) || engine.solve(level, advanced)) verify(engine, level, advanced);
      }
    }
  });
}

test('mirror supports 45-degree beams and requires every lantern', () => {
  const level = {n: 3, source: [1, -1, 0], mirrors: [4], target: null, sensors: [3, 1], walls: []};
  assert.equal(mirror.reflect(0, 1), 1);
  assert.deepEqual(mirror.trace(level, 6).path, [[1,-1], [1,0], [1,1], [0,1], [-1,1]]);
  assert.equal(mirror.won(level, 6), true);
  assert.equal(mirror.won(level, 0), false);
  assert.equal(mirror.reduce(level, 0, {type: 'rotate', i: 0, direction: 1}), 1);
  assert.equal(mirror.won({...level, sensors: [3, 8]}, 6), false);
  assert.equal(mirror.solve({...level, sensors: [3, 8], walls: [8]}, 6), null);
  const movable = {...level, mirrors: [0, 4], tracks: [{mirror: 1, cells: [0, 4]}]};
  const angled = 6 << 3;
  assert.equal(mirror.won(movable, angled), false);
  assert.equal(mirror.won(movable, angled | 64), true);
  assert.deepEqual(mirror.solve(movable, angled), [{type: 'shift', i: 0}]);
});

test('flood starts at any region and targets a specified color', () => {
  const level = {n: 2, colors: 3, target: 0};
  const initial = '0120';
  assert.equal(flood.regionAt(level, initial, 0), 1);
  assert.equal(flood.reduce(level, initial, {type: 'paint', i: 2, color: 0}), '0100');
  assert.equal(flood.reduce(level, initial, {type: 'paint', i: 0, color: 9}), initial);
  assert.equal(flood.won(level, '1111'), false);
  verify(flood, level, initial, 2);
});

test('flood optimized search matches unrestricted search on all 2×2 boards', () => {
  const level = {n: 2, colors: 3, target: 0};
  const queue = [{state: '0000', depth: 0}];
  // Use forward search from each input because some merges cannot be reversed.
  for (let i = 0; i < 81; i++) {
    const initial = i.toString(3).padStart(4, '0');
    queue.splice(0, queue.length, {state: initial, depth: 0});
    const seen = new Set([initial]);
    for (let index = 0; index < queue.length; index++) {
      const {state, depth} = queue[index];
      if (flood.won(level, state)) {
        assert.equal(flood.solve(level, initial).length, depth);
        break;
      }
      for (const action of flood.actions(level, state)) {
        const next = flood.reduce(level, state, action);
        if (!seen.has(next)) {
          seen.add(next);
          queue.push({state: next, depth: depth + 1});
        }
      }
    }
  }
});

test('relay has orthogonal neighbors, reversible moves and unreachable states', () => {
  assert.equal(relay.masks(3)[0], 0b1011);
  assert.equal(relay.masks(3)[4], 0b10111010);
  const level = {n: 4};
  const action = {type: 'toggle', i: 0};
  const after = relay.reduce(level, 0, action);
  assert.equal(relay.reduce(level, after, action), 0);
  assert.equal(relay.solve(level, 1), null);
  verify(relay, level, after, 1);
});

test('crate pushes one crate and respects corners and walls', () => {
  const level = {n: 4, walls: [7], exit: 10};
  const state = {p: 4, boxes: [5]};
  const right = {type: 'move', direction: 'right'};
  assert.deepEqual(crate.reduce(level, state, right), {p: 5, boxes: [6]});
  const blocked = {p: 5, boxes: [6]};
  assert.equal(crate.reduce(level, blocked, right), blocked);
  assert.equal(crate.reduce(level, {p: 4, boxes: []}, {type: 'jump'}).p, 4);
  assert.deepEqual(crate.reduce(level, {p: 9, boxes: []}, right), {p: 9, boxes: []});
  assert.deepEqual(crate.reduce(level, {p: 9, boxes: []}, {type: 'interact'}), {p: 9, boxes: [], rescued: true});
  assert.equal(crate.won(level, {p: 9, boxes: [], rescued: true}), true);
});

test('echo replays a fixed tape, stops, and detects collisions', () => {
  const level = {n: 4, walls: [], delay: 2, exit: 3, plate: 1};
  let state = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  const right = {type: 'move', direction: 'right'};
  verify(echo, level, state, 3);
  state = echo.reduce(level, echo.reduce(level, state, right), right);
  assert.equal(state.shadow, 0);
  const collision = echo.reduce(level, state, {type: 'move', direction: 'left'});
  assert.equal(collision.failed, true);
  assert.equal(echo.solve(level, collision), null);
  state = echo.reduce(level, state, right);
  assert.deepEqual(state, {p: 3, shadow: 1, queue: ['right','right'], cursor: 1, failed: false});
  const down = {type: 'move', direction: 'down'};
  state = echo.reduce(level, echo.reduce(level, state, down), down);
  assert.equal(state.shadow, 2);
  assert.equal(state.cursor, 2);
});

test('voxel uses two side projections, supported placement and limited inventory', () => {
  const level = {count: 8, initial: 1, targets: [3, 1], capacity: 1};
  assert.deepEqual(voxel.projection(level, 3), [3, 1]);
  assert.deepEqual(voxel.placements(level, 1, 0), [1, 2, 4]);
  assert.equal(voxel.reduce(level, 1, {type: 'cube', i: 0}), 1);
  assert.equal(voxel.reduce(level, 1, {type: 'cube', i: 7}), 1);
  verify(voxel, level, 1, 1);
  assert.equal(voxel.remaining(level, 3), 0);
  assert.equal(voxel.reduce(level, 3, {type: 'cube', i: 2}), 3);
});

test('mosaic places tray pieces, swaps occupants and rotates individual tiles', () => {
  const level = {n: 2};
  const initial = [16, 20, 24, 28];
  verify(mosaic, level, initial, 4);
  let state = mosaic.reduce(level, initial, {type: 'place', tile: 0, location: 0});
  state = mosaic.reduce(level, state, {type: 'place', tile: 1, location: 0});
  assert.deepEqual(state, [20, 0, 24, 28]);
  for (let i = 0; i < 4; i++) state = mosaic.reduce(level, state, {type: 'turn', tile: 1});
  assert.deepEqual(state, [20, 0, 24, 28]);
});

test('echo treats missing platforms as fatal for either timeline', () => {
  const level = {n: 3, walls: [1], delay: 1, exit: 2, plate: 0};
  const initial = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  const fallen = echo.reduce(level, initial, {type: 'move', direction: 'right'});
  assert.equal(fallen.p, -1);
  assert.equal(fallen.failed, true);
  assert.equal(echo.solve(level, fallen), null);
  const waiting = echo.reduce(level, initial, {type: 'move', direction: 'wait'});
  assert.equal(waiting.p, 0);
  assert.equal(waiting.failed, false);
});

test('echo opens the altar path only while darkness holds the button', () => {
  const level = {n: 3, walls: [], gates: [1], delay: 1, exit: 2, plate: 0};
  const initial = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  const closed = echo.reduce(level, initial, {type: 'move', direction: 'right'});
  assert.equal(closed.failed, true);
  const replay = {...initial, queue: ['wait']};
  assert.equal(echo.opened(level, replay), true);
  const bridge = echo.reduce(level, replay, {type: 'move', direction: 'right'});
  assert.equal(bridge.p, 1);
  assert.equal(bridge.failed, false);
  const altar = echo.reduce(level, bridge, {type: 'move', direction: 'right'});
  assert.equal(echo.won(level, altar), true);
});
