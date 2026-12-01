import * as mirror from '../public/games/mirror.js';
import * as flood from '../public/games/flood.js';
import * as relay from '../public/games/switch.js';

import * as crate from '../public/games/crate.js';
import * as echo from '../public/games/echo.js';
import * as voxel from '../public/games/voxel.js';
import {projectedBounds} from '../public/voxel-3d.js';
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
  ['echo', echo, [[3, 6], [5, 9], [7, 14]], 25],
  ['voxel', voxel, [[1, 2], [3, 4], [5, 6]], 25],
  ['mosaic', mosaic, [[5, 8], [10, 16], [14, 22]], 25]
];

function verify(engine, level, state, expected) {
  const solution = engine.solve(level, state);
  assert.ok(solution, 'solution exists');
  if (expected !== undefined) assert.equal(solution.length, expected);
  for (let i = 0; i < solution.length; i++) {
    assert.ok(!engine.won(level, state));
    assert.ok(engine.actions(level, state).some(a => a.type === solution[i].type && Object.keys(solution[i]).every(key => a[key] === solution[i][key])));
    state = engine.reduce(level, state, solution[i]);
  }
  assert.ok(engine.won(level, state));
  assert.deepEqual(engine.solve(level, state), []);
}

for (const [name, engine, bands, samples] of games) {
  test(`${name}: campaign, deterministic generation, and solution replay`, () => {
    const campaign = engine.levels();
    assert.equal(campaign.length, name === 'relay' ? 12 : 9);
    assert.deepEqual(campaign, snapshot[name]);
    const layouts = new Set(campaign.map(({seed, difficulty, par, id, title, ...layout}) => JSON.stringify(layout)));
    assert.equal(layouts.size, campaign.length);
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
        assert.ok(level.buttons.length > 0 && level.panels.length > 0);
        assert.ok(level.panels.every(panel => level.buttons.some(button => button.color === panel.color)));
        assert.ok(level.panels.every(panel => ['pressed', 'unpressed'].includes(panel.activeWhen)));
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
  assert.deepEqual([...flood.regionAt(level, initial, 0)], [0]);
  assert.equal(flood.reduce(level, initial, {type: 'paint', i: 2, color: 0}), '0100');
  assert.equal(flood.reduce(level, initial, {type: 'paint', i: 0, color: 9}), initial);
  assert.equal(flood.won(level, '1111'), false);
  verify(flood, level, initial, 2);
  const blocked = {n: 3, rows: 2, colors: 2, target: 1};
  const board = '01x10x';
  assert.equal(flood.reduce(blocked, board, {type: 'paint', i: 2, color: 1}), board);
  assert.equal(flood.reduce(blocked, board, {type: 'paint', i: 0, color: 1}), '11x10x');
  assert.equal(flood.won(blocked, '11x11x'), true);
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

test('echo records directions, replays them and uses the altar as the only goal', () => {
  const level = {n: 6, walls: [7, 8, 9, 10], delay: 3, exit: 11, buttons: [{i: 3, color: 'yellow'}], panels: [{cells: [5], color: 'yellow', activeWhen: 'unpressed'}]};
  let state = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  const right = {type: 'move', direction: 'right'};
  verify(echo, level, state);
  assert.equal(echo.actions(level, state).length, 4);
  for (let i = 0; i < 3; i++) state = echo.reduce(level, state, right);
  assert.equal(state.p, 3);
  assert.equal(state.queue.length, 3);
  for (const action of [right, right, {type:'move', direction:'left'}, right]) state = echo.reduce(level, state, action);
  assert.equal(state.p, 11);
  assert.equal(state.shadow, 3);
  assert.equal(echo.won(level, state), true);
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
  assert.equal(mosaic.reduce(level, state, {type: 'place', tile: 1, location: 0}), state);
  assert.equal(mosaic.reduce(level, state, {type: 'place', tile: 0, location: 5}), state);
  state = mosaic.reduce(level, state, {type: 'place', tile: 0, location: 4});
  assert.deepEqual(state, [16, 20, 24, 28]);
  for (let i = 0; i < 4; i++) state = mosaic.reduce(level, state, {type: 'turn', tile: 1});
  assert.deepEqual(state, [16, 20, 24, 28]);
  state = mosaic.reduce(level, state, {type: 'place', tile: 0, location: 0});
  state = mosaic.reduce(level, state, {type: 'collect'});
  assert.deepEqual(state.map(value => Math.floor(value / 4)), [4,5,6,7]);
});

test('echo distinguishes safe falls, fatal voids and ladder boundaries', () => {
  const level = {n: 3, walls: [1, 4, 7], ladders: [0, 3], delay: 1, exit: 5};
  const initial = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  assert.equal(echo.moveActor(level, initial, 0, 'up'), -2);
  const fallen = echo.moveActor(level, initial, 0, 'right');
  assert.equal(fallen, -1);
  const ladder = {...level, walls: [4, 7]};
  assert.equal(echo.moveActor(ladder, initial, 0, 'down'), 3);
  assert.equal(echo.moveActor(ladder, initial, 3, 'up'), 0);
  assert.equal(echo.moveActor(ladder, initial, 0, 'left'), -2);
  const thorns = {...level, thorns: [1]};
  assert.equal(echo.moveActor(thorns, initial, 0, 'right'), -1);
  const replay = {...initial, queue: ['right']};
  assert.equal(echo.reduce(level, replay, {type: 'move', direction: 'left'}), replay);
  const blockedTape = {...initial, p: 5, queue: ['left']};
  const moved = echo.reduce(level, blockedTape, {type: 'move', direction: 'left'});
  assert.equal(moved.shadow, 0);
  assert.equal(moved.cursor, 1);
  assert.equal(echo.moveActor({n: 2, rows: 4, walls: [], ladders: [0,2,4,6]}, initial, 0, 'down'), 6);
});

test('echo changes both actors landing when a colored panel retracts', () => {
  const level = {n: 3, walls: [3, 4, 5, 6, 7, 8], delay: 2, exit: 2, buttons: [{i: 0, color: 'yellow'}], panels: [{cells: [1], color: 'yellow', activeWhen: 'pressed'}]};
  const initial = {p: 0, shadow: 0, queue: [], cursor: 0, failed: false};
  const state = echo.reduce(level, initial, {type: 'move', direction: 'right'});
  assert.equal(state.p, -1);
  assert.equal(state.failed, true);
  assert.equal(echo.supported(level, state, 1), false);
  assert.equal(echo.moveActor(level, state, 1, 'right'), 2);
});

test('audited regressions independent of campaign seeds', () => {
  const optics = {n: 5, source: [1,-1,0], target: null, mirrors: [7,17], walls: [], sensors: [12,18]};
  const initial = 2 | (1 << 3);
  assert.deepEqual(mirror.solve(optics, initial), [{type:'rotate', i:1, direction:1}]);
  const canvas = {n: 3, rows: 1, colors: 2, target: 0};
  verify(flood, canvas, '1x1', 2);
  const room = {n: 3, exit: 4, opening: 'right', walls: []};
  const side = {p: 1, boxes: []};
  assert.equal(crate.reduce(room, side, {type:'interact'}), side);
  assert.equal(crate.won(room, crate.reduce(room, {p:3, boxes:[]}, {type:'interact'})), true);
});

test('plate pressed by replay is resolved before the player falls', () => {
  const level = {n: 3, rows: 2, walls: [1,4], delay: 1, exit: 2,
    buttons: [{i:3,color:'blue'}], panels: [{cells:[1],color:'blue',activeWhen:'pressed'}]};
  const state = {p:0,shadow:4,queue:['left'],cursor:0,failed:false};
  const next = echo.reduce(level,state,{type:'move',direction:'right'});
  assert.equal(next.p,1);
  assert.equal(next.shadow,3);
  assert.equal(next.failed,false);
});

test('same-tick exchange is contact, following behind is not', () => {
  const level = {n: 3, rows: 1, walls: [], delay: 1, exit: 2};
  const right = {type:'move', direction:'right'};
  const crossing = {p:0,shadow:1,queue:['left'],cursor:0,failed:false};
  assert.equal(echo.reduce(level,crossing,right).failed,true);
  const following = {p:1,shadow:0,queue:['right'],cursor:0,failed:false};
  const next = echo.reduce(level,following,right);
  assert.deepEqual([next.p,next.shadow,next.failed],[2,1,false]);
});

test('camera frames both plates across orbit and canvas sizes', () => {
  for (const rows of [2,3]) for (const [w,h] of [[300,277],[500,460],[520,300]]) {
    for (const pitch of [.35,.65,1.12]) for (let turn = 0; turn < 360; turn += 3) {
      const view = {pitch,yaw:turn*Math.PI/180};
      for (const [x,y] of projectedBounds(w,h,view,rows)) {
        assert.ok(x >= 10 && x <= w-10 && y >= 10 && y <= h-10);
      }
    }
  }
});

test('rescue opens its cage tile without ending a multi-cage level', () => {
  const level = {n:4,walls:[],cages:[{i:1,opening:'right'},{i:2,opening:'right'}]};
  const start = {p:0,boxes:[],freed:0,rescued:false};
  const right = {type:'move',direction:'right'};
  assert.equal(crate.reduce(level,start,right),start);
  const freed = crate.reduce(level,start,{type:'interact',i:1});
  assert.equal(crate.won(level,freed),false);
  const crossed = crate.reduce(level,freed,right);
  assert.equal(crossed.p,1);
  assert.equal(crate.won(level,crate.reduce(level,crossed,{type:'interact',i:2})),true);
});

test('dye spreading follows the connected route around a hole', () => {
  const level = {n:3,rows:3};
  assert.equal(flood.regionDepths(level,'0x00x0000',0).get(2),6);
});

test('echo emits position before falling so plate contact can be shown in order', () => {
  const level = snapshot.echo[2];
  let state = level.initial;
  let stages;
  for (let move = 0; move < 5; move++) {
    stages = [];
    state = echo.reduce(level,state,{type:'move',direction:'right'},step=>stages.push(step));
  }
  assert.deepEqual(stages.map(step=>step.type),['step','fall']);
  assert.deepEqual(stages.map(step=>step.state.p),[5,11]);
});
