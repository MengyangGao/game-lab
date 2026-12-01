import {bit, indices, neighbors, choose, campaign, popcount} from './common.js';

const flipMasks = new Map();

export function masks(n) {
  return indices(n * n).map(i => neighbors(i, n).reduce((mask, j) => mask | bit(j), bit(i)));
}

function flipsFor(n) {
  if (!flipMasks.has(n)) flipMasks.set(n, masks(n));
  return flipMasks.get(n);
}

function chase(n, initial) {
  if (!Number.isInteger(initial) || initial < 0 || initial >= bit(n * n)) return null;
  const flips = flipsFor(n);
  let best = null;
  for (let firstRow = 0; firstRow < bit(n); firstRow++) {
    let state = initial;
    let presses = firstRow;
    for (let i = 0; i < n; i++) {
      if (firstRow & bit(i)) state ^= flips[i];
    }
    // Once the first row is chosen, every later press is forced by the lamp above.
    for (let i = n; i < n * n; i++) {
      if (!(state & bit(i - n))) continue;
      state ^= flips[i];
      presses |= bit(i);
    }
    if (state === 0 && (best === null || popcount(presses) < popcount(best))) best = presses;
  }
  return best;
}

export const won = (_, state) => state === 0;
export const actions = level => indices(level.n * level.n).map(i => ({type: 'toggle', i}));

export function reduce(level, state, action) {
  const i = action?.i;
  return action?.type === 'toggle' && Number.isInteger(i) && i >= 0 && i < level.n * level.n
    ? state ^ flipsFor(level.n)[i] : state;
}

export function solve(level, state) {
  const presses = chase(level.n, state);
  return presses === null ? null : actions(level).filter(({i}) => presses & bit(i));
}

function candidate(rand, difficulty) {
  const n = difficulty === 0 ? 3 : 4;
  const flips = flipsFor(n);
  const remaining = indices(n * n);
  let initial = 0;
  for (let m = 0; m < 2 + difficulty * 2; m++) {
    const [i] = remaining.splice(rand(remaining.length), 1);
    initial ^= flips[i];
  }
  return {n, initial};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[2,2], [3,4], [5,6]], candidate, solve);
export const levels = () => [...campaign({generate}, [
  [0, 9, '熄灯之前'], [0, 43, '十字联动'], [0, 317, '边角余光'],
  [1, 15, '四乘四'], [1, 55, '灯阵交叠'], [1, 721, '静默回路'],
  [2, 15, '逆向推演'], [2, 103, '交错脉冲'], [2, 917, '长夜']
]), ...[
  ['五行微光', [0, 6, 12, 18, 24]],
  ['交叉回路', [1, 3, 7, 10, 14, 17, 21, 23]],
  ['余火', [0, 2, 5, 9, 11, 12, 16, 19, 20, 22, 24]]
].map(([title, switches], index) => {
  const n = 5;
  const initial = switches.reduce((state, i) => state ^ flipsFor(n)[i], 0);
  return {n, initial, difficulty: 2, par: solve({n}, initial).length, title, id: String(index + 10)};
})];
