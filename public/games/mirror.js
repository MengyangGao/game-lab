import {bit, indices, choose, campaign, shortest} from './common.js';

const dr = [0, 1, 1, 1, 0, -1, -1, -1];
const dc = [1, 1, 0, -1, -1, -1, 0, 1];
const trackOffset = level => level.mirrors.length * 3;

export const orientation = (state, i) => (state >> (i * 3)) & 7;
export const reflect = (direction, angle) => (angle - direction + 16) % 8;

export function mirrorPositions(level, state) {
  const positions = level.mirrors.slice();
  for (const [index, track] of (level.tracks ?? []).entries()) {
    positions[track.mirror] = track.cells[state & bit(trackOffset(level) + index) ? 1 : 0];
  }
  return positions;
}

export function trace(level, state) {
  const {n, source, target, walls, sensors} = level;
  const positions = mirrorPositions(level, state);
  let [row, column, direction] = source;
  const path = [[row, column]];
  const seen = new Set();
  const lit = new Set();
  let receiver = !Number.isInteger(target);
  const encountered = new Set();
  const outgoing = new Map();
  while (true) {
    row += dr[direction];
    column += dc[direction];
    path.push([row, column]);
    if (row < 0 || row >= n || column < 0 || column >= n) break;
    const i = row * n + column;
    const key = 8 * i + direction;
    if (seen.has(key) || walls.includes(i)) break;
    seen.add(key);
    if (sensors.includes(i)) lit.add(i);
    if (i === target) {
      receiver = true;
      break;
    }
    const mirror = positions.indexOf(i);
    if (mirror !== -1) {
      encountered.add(mirror);
      direction = reflect(direction, orientation(state, mirror));
      if (!outgoing.has(mirror)) outgoing.set(mirror,[dr[direction],dc[direction]]);
    }
  }
  return {path, lit, encountered, outgoing, won: receiver && lit.size === sensors.length};
}

export function actions(level) {
  return [
    ...level.mirrors.flatMap((_, i) => [{type: 'rotate', i, direction: -1}, {type: 'rotate', i, direction: 1}]),
    ...(level.tracks ?? []).map((_, i) => ({type: 'shift', i}))
  ];
}

export function reduce(level, state, action) {
  const i = action?.i;
  if (!Number.isInteger(i) || i < 0) return state;
  if (action?.type === 'rotate' && i < level.mirrors.length && [-1, 1].includes(action.direction)) {
    const angle = (orientation(state, i) + action.direction + 8) % 8;
    const mask = 7 << (i * 3);
    return (state & ~mask) | (angle << (i * 3));
  }
  if (action?.type === 'shift' && i < (level.tracks ?? []).length) return state ^ bit(trackOffset(level) + i);
  return state;
}

export function solve(level, state) {
  if (trace(level, state).won) return [];
  const focused = (level, state) => {
    const {encountered} = trace(level, state);
    return [
      ...[...encountered].flatMap(i => [{type: 'rotate', i, direction: -1}, {type: 'rotate', i, direction: 1}]),
      ...(level.tracks ?? []).map((_, i) => ({type: 'shift', i}))
    ];
  };
  return shortest(level, state, {key: String, won: (level, state) => trace(level, state).won, actions: focused, reduce});
}

function candidate(rand, difficulty) {
  const n = 5 + difficulty;
  const occupied = new Set();
  const route = [];
  const mirrors = [];
  const start = rand(n);
  let row = start;
  let column = -1;
  let direction = 0;
  for (let turn = 0; turn <= 2 + difficulty; turn++) {
    const segment = [];
    for (let step = 1; step < n * 2; step++) {
      const r = row + step * dr[direction];
      const c = column + step * dc[direction];
      const i = r * n + c;
      if (r < 0 || r >= n || c < 0 || c >= n || occupied.has(i)) break;
      segment.push(i);
    }
    if (!segment.length) return null;
    const length = 1 + rand(Math.min(segment.length, n));
    for (const i of segment.slice(0, length)) {
      occupied.add(i);
      route.push(i);
    }
    const end = route.at(-1);
    row = Math.floor(end / n);
    column = end % n;
    if (turn === 2 + difficulty) break;
    const angle = rand(8);
    const next = reflect(direction, angle);
    if (next === direction || next === (direction + 4) % 8) return null;
    mirrors.push(end);
    direction = next;
  }
  const sensorOptions = route.slice(0, -1).filter(i => !mirrors.includes(i));
  if (sensorOptions.length < 1 + difficulty) return null;
  const sensors = Array.from({length: 1 + difficulty}, () => sensorOptions.splice(rand(sensorOptions.length), 1)[0]);
  const empty = indices(n * n).filter(i => !occupied.has(i));
  const take = () => empty.splice(rand(empty.length), 1)[0];
  if (difficulty) mirrors.push(take());
  const walls = Array.from({length: 2 + difficulty}, take);
  const tracks = [];
  for (let i = 0; i < difficulty; i++) {
    const original = mirrors[i];
    const displaced = take();
    mirrors[i] = displaced;
    tracks.push({mirror: i, cells: [displaced, original]});
  }
  const initial = rand(1 << (mirrors.length * 3));
  return {n, source: [start, -1, 0], target: null, mirrors, walls, sensors, tracks, initial};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[1,3], [3,6], [5,9]], candidate, solve);
export const won = (level, state) => trace(level, state).won;
export const levels = () => campaign({generate}, [
  [0, 24, '初次折射'], [0, 86, '窗边微光'], [0, 298, '折返廊道'],
  [1, 12, '移动承接器'], [1, 73, '侧光'], [1, 682, '石阵间隙'],
  [2, 6, '双重校准'], [2, 183, '光路回旋'], [2, 817, '暗室传输']
]);
