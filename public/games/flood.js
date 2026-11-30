import {indices, choose, campaign} from './common.js';

const adjacentCaches = new Map();
function adjacent(level) {
  const key = `${level.n}x${level.rows}`;
  if (adjacentCaches.has(key)) return adjacentCaches.get(key);
  const width = level.n;
  const height = level.rows ?? level.n;
  const result = indices(width * height).map(i => {
    const row = Math.floor(i / width);
    const column = i % width;
    return [
      ...(row > 0 ? [i-width] : []),
      ...(column < width-1 ? [i+1] : []),
      ...(row < height-1 ? [i+width] : []),
      ...(column > 0 ? [i-1] : [])
    ];
  });
  adjacentCaches.set(key, result);
  return result;
}

export function regionDepths(level,state,start) {
  if (!Number.isInteger(start) || start < 0 || start >= state.length || state[start] === 'x') return new Map();
  const depths = new Map([[start,0]]);
  const neighbors = adjacent(level);
  for (const [position,distance] of depths) {
    for (const next of neighbors[position]) {
      if (!depths.has(next) && state[next] === state[start]) depths.set(next,distance+1);
    }
  }
  return depths;
}

export const regionAt = (level,state,start) => new Set(regionDepths(level,state,start).keys());

export const won = (level, state) => [...state].every(color => color === 'x' || Number(color) === level.target);

function components(level, state) {
  const neighbors = adjacent(level);
  const result = [];
  const visited = new Set();
  for (const start of indices(state.length)) {
    if (state[start] === 'x' || visited.has(start)) continue;
    const cells = regionDepths(level, state, start);
    for (const i of cells.keys()) visited.add(i);
    const borders = new Set();
    for (const i of cells.keys()) {
      for (const next of neighbors[i]) {
        if (!cells.has(next) && state[next] !== 'x') borders.add(Number(state[next]));
      }
    }
    result.push({start, cells:[...cells.keys()], borders});
  }
  return result;
}

export const actions = (level, state) => components(level, state).flatMap(({start}) =>
  indices(level.colors).filter(color => state[start] !== String(color)).map(color => ({type: 'paint', i: start, color})));

function repaint(state, cells, color) {
  const tiles = state.split('');
  for (const i of cells) tiles[i] = String(color);
  return tiles.join('');
}

export function reduce(level, state, action) {
  const {i, color} = action ?? {};
  if (action?.type !== 'paint' || !Number.isInteger(i) || i < 0 || i >= state.length || state[i] === 'x' ||
      !Number.isInteger(color) || color < 0 || color >= level.colors || state[i] === String(color)) return state;
  return repaint(state, regionAt(level, state, i), color);
}

export function solve(level, state) {
  if (won(level, state)) return [];
  const target = String(level.target);
  const path = [];
  const failed = new Map();
  function search(board, remaining) {
    const colors = new Set(board.replaceAll('x', ''));
    colors.delete(target);
    if (!colors.size) return true;
    if (colors.size > remaining || (failed.get(board) ?? -1) >= remaining) return false;
    const regions = components(level, board);
    if (regions.length === 1) {
      path.push({type: 'paint', i: regions[0].start, color: level.target});
      return true;
    }
    for (const {start, cells, borders} of regions) {
      const options = borders.size || board[start] === target ? borders : [level.target];
      for (const color of options) {
        path.push({type: 'paint', i: start, color});
        if (search(repaint(board, cells, color), remaining - 1)) return true;
        path.pop();
      }
    }
    failed.set(board, remaining);
    return false;
  }
  for (let limit = 1; limit <= state.length; limit++) {
    if (search(state, limit)) return path;
  }
  return null;
}

export const coverage = (level, state) => [
  state.split('').filter(tile => Number(tile) === level.target).length,
  state.split('').filter(tile => tile !== 'x').length
];

function candidate(rand, difficulty) {
  const n = 9;
  const rows = 7;
  const colors = 3 + Number(difficulty > 0);
  const target = rand(colors);
  const seeds = indices(5 + difficulty).map(() => ({
    row:rand(rows-1),column:rand(n-1),color:rand(colors)
  }));
  const initial = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < n; column++) {
      if (row === rows - 1 || column === n - 1) {
        initial.push('x');
        continue;
      }
      let nearest;
      let distance = Infinity;
      for (const seed of seeds) {
        const value = Math.abs(seed.row-row)+Math.abs(seed.column-column)+rand(3)*.3;
        if (value < distance) {
          distance = value;
          nearest = seed;
        }
      }
      initial.push(String(nearest.color));
    }
  }
  for (let hole = 0; hole < 1 + difficulty; hole++) {
    const i = 1 + rand(rows-2) * n + 1 + rand(n-2);
    initial[i] = 'x';
  }
  return {n, rows, colors, target, initial: initial.join('')};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[2,3], [4,5], [5,7]], candidate, solve);
export const levels = () => {
  const result = campaign({generate}, [
    [0, 41, '第一滴颜料'], [0, 76, '早晨的窗'], [0, 94, '相邻色块'],
    [1, 29, '染料分岔'], [1, 71, '纸上潮汐'], [1, 121, '回旋色域'],
    [2, 16, '混色练习'], [2, 163, '暮色拼盘'], [2, 855, '满幅渐染']
  ]);
  result[0].limit = result[0].par + 1;
  return result;
};
